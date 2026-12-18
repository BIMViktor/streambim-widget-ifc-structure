import type { HierarchyResult, PropertyGroup, TreeNode } from "./hierarchy-types";
import { extractFileDescriptionStrings, extractFileSchema, resolveMvd } from "./mvd";
import { decodeIfcString } from "./ifc-step-string";
import {
  getTreeBuildRules,
  resolveModelProfile,
  resolveSchemaFamily,
  shouldIncludeElements,
  type TreeBuildRules,
} from "./tree-profile";

import {
  canonicalGroupKey,
  canonicalIfcTypeName,
  groupLabel,
  isIfcSpatialEntityType,
  toIfcType,
} from "./ifc-type-meta";
import {
  elementSpecificGroup,
  fileHeaderGroup,
  locationGroup,
  parseDefinesByProperties,
  parseFileHeader,
  parsePropertySet,
  parsePropertyValue,
  parseRefList,
  psetGroup,
  splitStepArgs,
  type ParsedProperty,
  type ParsedPropertySet,
} from "./ifc-properties";

const MAX_GROUP_ITEMS = 150;
const MAX_PROJECT_PROPS = 40;
/** Groups larger than this start collapsed; leaves load on expand. */
const PACK_GROUP_THRESHOLD = 40;

function packGroup(node: TreeNode, total: number, leaves: TreeNode[]): TreeNode {
  const packed = total > PACK_GROUP_THRESHOLD;
  return {
    ...node,
    count: total,
    packed,
    children: packed ? [] : leaves,
    lazyChildren: packed ? leaves : undefined,
    truncated: total > MAX_GROUP_ITEMS,
  };
}

type EntityInfo = {
  id: number;
  type: string;
  guid: string;
  name: string;
  /** Room/space long name (Revit LongName / Description). */
  longName?: string;
  args: string[];
};

/** Skip element-level psets when collecting project metadata. */
const ELEMENT_PSET_RE =
  /^Pset_(Beam|Column|Slab|Wall|Door|Window|Pipe|Duct|Cable|Covering|Railing|Stair|Ramp|Footing|Pile|Plate|Member|Curtain|Chimney|Roof|Furniture|Light|Sanitary|Flow|Distribution|Element|Opening|Voiding|Proxy)/i;

const PRODUCT_LINE =
  /^#\d+\s*=\s*IFC(?!REL|TYPE|PROPERTY|MATERIAL|OWNER|GEOM|REPRESENT|CARTESIAN|DIRECTION|AXIS|LOCAL|SHAPE|STYLE|PRESENT|MEASURE|UNIT|SI|CONVERSION|DERIVED|ORGAN|APPLICATION|PERSON|POST|ADDRESS|PROJECTED|COORDINATE|PLANE|CURVE|POINT|VECTOR|TRANSFORM|PROFILE|BOOLEAN|MAPPED|FACET|TRIANG|POLY|INDEX|TEXT|COLOUR|DRAUGHT|PREDEFINED|SURFACE|BOUND|HALF|TEX|IMAGE|LIGHT|FILL|STYLED|CONTEXT|UNITASSIGNMENT|GEOMETRIC|TOPOLOGY|CONNECTED|EDGE|FACE|LOOP|SHELL|SOLID|COMPOSITE|SECTION|REVOL|EXTRUD|SWEPT|ADVANCED|RECT|POLYGON|CIRCLE|ELLIPSE|LINE|BSPLINE|TRIMMED|OFFSET|ARBITRARY|CLOTHOID|SPIRAL|GRADIENT|ALIGNMENT|REFERENT|POSITIONING|GRID|PORT|SYSTEM|GROUP|ACTOR|RESOURCE|COST|SCHEDULE|TASK|WORK|PROCEDURE|EVENT|CONTROL|DOCUMENT|LIBRARY|CLASSIFICATION|MATERIALDEF|PROFILEDEF|DOOR|WINDOW|OPENING|FURNIT|ELEMENTTYPE|SPATIALZONE|ANNOTATION|GRID|PORT|VIRTUAL|PROXY|OPENELEMENT)[A-Z0-9_]*/;

function decodeIfcText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("iso-8859-1").decode(bytes);
  }
}

function entityName(strings: string[]): string {
  const name = strings[1] ?? "";
  const description = strings[2] ?? "";
  return name || description;
}

function parseEntityLine(line: string): EntityInfo | null {
  const m = line.match(/^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(/i);
  if (!m) return null;
  const id = Number(m[1]);
  const type = m[2].toUpperCase();
  const open = line.indexOf("(");
  const close = line.lastIndexOf(")");
  const args = open >= 0 && close > open ? splitStepArgs(line.slice(open + 1, close)) : [];
  const strings = extractQuotedStrings(line);
  const guid = strings[0] ?? "";
  const name =
    isSpatialType(type) || type === "IFCPROJECT" || (type.startsWith("IFC") && !type.startsWith("IFCREL"))
      ? entityName(strings)
      : "";
  const longName =
    type === "IFCSPACE" && strings.length > 2
      ? (strings[2] ?? "").trim() || undefined
      : undefined;
  return { id, type, guid, name, longName, args };
}

function extractQuotedStrings(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] !== "'") { i++; continue; }
    i++;
    let raw = "";
    while (i < line.length) {
      if (line[i] === "\\") {
        raw += line[i++];
        if (i < line.length) raw += line[i++];
        continue;
      }
      if (line[i] === "'") break;
      raw += line[i++];
    }
    out.push(decodeIfcString(raw));
    if (line[i] === "'") i++;
  }
  return out;
}

function isSpatialType(type: string): boolean {
  return isIfcSpatialEntityType(type);
}

function parseAggregateParent(line: string): { parent: number; children: number[] } | null {
  const open = line.indexOf("(");
  if (open < 0) return null;
  const parts = splitStepArgs(line.slice(open + 1, line.lastIndexOf(")")));
  if (parts.length < 6) return null;
  const parentMatch = parts[4].match(/#(\d+)/);
  if (!parentMatch) return null;
  const childMatch = parts[5].match(/\(([^)]*)\)/);
  return {
    parent: Number(parentMatch[1]),
    children: childMatch ? parseRefList(childMatch[1]) : [],
  };
}

function parseContainedInSpatial(line: string): { parent: number; children: number[] } | null {
  if (!/IFCRELCONTAINEDINSPATIALSTRUCTURE/i.test(line)) return null;
  const open = line.indexOf("(");
  if (open < 0) return null;
  const parts = splitStepArgs(line.slice(open + 1, line.lastIndexOf(")")));
  if (parts.length < 6) return null;
  const parentMatch = parts[5].match(/#(\d+)/);
  if (!parentMatch) return null;
  const childMatch = parts[4].match(/\(([^)]*)\)/);
  return {
    parent: Number(parentMatch[1]),
    children: childMatch ? parseRefList(childMatch[1]) : [],
  };
}

function addChildren(map: Map<number, number[]>, parent: number, children: number[]) {
  if (!children.length) return;
  const list = map.get(parent) ?? [];
  list.push(...children);
  map.set(parent, list);
}

function formatSpaceName(ent: EntityInfo): string {
  const num = (ent.name || "").trim();
  const label = (ent.longName || "").trim();
  if (num && label && num !== label) return `${num} ${label}`;
  return num || label || "Space";
}

function toSpaceNode(ent: EntityInfo): TreeNode {
  return {
    id: ent.id,
    type: "IfcElement",
    name: formatSpaceName(ent),
    guid: ent.guid,
    children: [],
  };
}

function buildSpacesFolder(spaces: EntityInfo[], rootId: number): TreeNode | null {
  if (!spaces.length) return null;
  const leaves = spaces
    .map(toSpaceNode)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const id = -(hash("spaces-folder" + rootId) % 2_000_000_000);
  return packGroup(
    {
      id,
      type: "IfcGroup",
      name: "Spaces",
      guid: "",
      children: [],
    },
    leaves.length,
    leaves,
  );
}

function toTreeNode(ent: EntityInfo, children: TreeNode[] = []): TreeNode {
  return {
    id: ent.id,
    type: toIfcType(ent.type),
    name: ent.name,
    guid: ent.guid,
    children,
  };
}

function leafNode(ent: EntityInfo): TreeNode {
  return toTreeNode(ent);
}

/** Roll element groups up past hoisted spatial containers (see tree-profile). */
function collectHoistedElements(
  spatialId: number,
  entities: Map<number, EntityInfo>,
  childrenOf: Map<number, number[]>,
  byType: Map<string, EntityInfo[]>,
  rules: TreeBuildRules,
  seen: Set<number>,
): void {
  if (seen.has(spatialId)) return;
  seen.add(spatialId);

  for (const cid of childrenOf.get(spatialId) ?? []) {
    const child = entities.get(cid);
    if (!child) continue;
    if (rules.hoistSpatialTypes.has(child.type)) {
      collectHoistedElements(cid, entities, childrenOf, byType, rules, seen);
    } else if (isSpatialType(child.type)) {
      collectHoistedElements(cid, entities, childrenOf, byType, rules, seen);
    } else {
      addToTypeGroup(byType, child);
    }
  }
}

function addToTypeGroup(byType: Map<string, EntityInfo[]>, ent: EntityInfo): void {
  const key = canonicalGroupKey(ent.type);
  const list = byType.get(key) ?? [];
  list.push(ent);
  byType.set(key, list);
}

/** Pull products from rooms/spaces up to the parent storey (building models). */
function collectProductsFromSpatial(
  spatialId: number,
  entities: Map<number, EntityInfo>,
  childrenOf: Map<number, number[]>,
  byType: Map<string, EntityInfo[]>,
  seen: Set<number>,
): void {
  if (seen.has(spatialId)) return;
  seen.add(spatialId);

  for (const cid of childrenOf.get(spatialId) ?? []) {
    const child = entities.get(cid);
    if (!child) continue;
    if (child.type === "IFCSPACE" || child.type === "IFCZONE") {
      collectProductsFromSpatial(cid, entities, childrenOf, byType, seen);
    } else if (!isSpatialType(child.type)) {
      addToTypeGroup(byType, child);
    }
  }
}

function buildTypeGroups(
  byType: Map<string, EntityInfo[]>,
  rootId: number,
): TreeNode[] {
  return [...byType.entries()]
    .sort(([a], [b]) => groupLabel(a).localeCompare(groupLabel(b), undefined, { sensitivity: "base" }))
    .map(([type, items]) => {
      const sorted = [...items].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      );
      const total = sorted.length;
      const leaves = sorted.slice(0, MAX_GROUP_ITEMS).map(leafNode);
      const id = -(hash(type + rootId) % 2_000_000_000);
      return packGroup(
        {
          id,
          type: canonicalIfcTypeName(type),
          name: groupLabel(type),
          guid: "",
          children: [],
        },
        total,
        leaves,
      );
    });
}

function buildTree(
  rootId: number,
  entities: Map<number, EntityInfo>,
  childrenOf: Map<number, number[]>,
  rules: TreeBuildRules,
  includeElements: boolean,
  visited: Set<number>,
): TreeNode {
  const el = entities.get(rootId);
  if (!el) {
    return { id: rootId, type: "Unknown", name: `#${rootId}`, guid: "", children: [] };
  }
  if (visited.has(rootId)) {
    return toTreeNode(el);
  }
  visited.add(rootId);

  const childIds = childrenOf.get(rootId) ?? [];
  const spatialChildren: TreeNode[] = [];
  const storeySpaces: EntityInfo[] = [];
  const byType = new Map<string, EntityInfo[]>();

  for (const cid of childIds) {
    const child = entities.get(cid);
    if (!child) continue;

    if (child.type === "IFCSPACE" && rules.showSpatialTypes.has("IFCSPACE")) {
      if (includeElements) {
        collectProductsFromSpatial(cid, entities, childrenOf, byType, new Set());
      }
      storeySpaces.push(child);
      continue;
    }

    if (rules.hoistSpatialTypes.has(child.type)) {
      if (includeElements) {
        collectHoistedElements(cid, entities, childrenOf, byType, rules, new Set());
      }
      continue;
    }

    if (isSpatialType(child.type)) {
      spatialChildren.push(buildTree(cid, entities, childrenOf, rules, includeElements, visited));
    } else if (includeElements) {
      addToTypeGroup(byType, child);
    }
  }

  spatialChildren.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const groups = buildTypeGroups(byType, rootId);
  const spacesFolder = buildSpacesFolder(storeySpaces, rootId);
  const tail = spacesFolder ? [spacesFolder, ...spatialChildren] : spatialChildren;

  // Unified order: type groups first, then Spaces folder, then deeper spatial levels
  return toTreeNode(el, [...groups, ...tail]);
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Project-level property sets (IfcRelDefinesByProperties → IfcProject). Works for any exporter. */
function collectProjectMetadata(
  projectId: number | null,
  definesByProps: { objectIds: number[]; psetId: number }[],
  propertySets: Map<number, ParsedPropertySet>,
  propertyValues: Map<number, ParsedProperty>,
): Record<string, string> | undefined {
  if (projectId == null) return undefined;
  const setup: Record<string, string> = {};
  let count = 0;

  for (const rel of definesByProps) {
    if (!rel.objectIds.includes(projectId) || count >= MAX_PROJECT_PROPS) continue;
    const pset = propertySets.get(rel.psetId);
    if (!pset?.name || ELEMENT_PSET_RE.test(pset.name)) continue;

    for (const pid of pset.props) {
      if (count >= MAX_PROJECT_PROPS) break;
      const p = propertyValues.get(pid);
      if (!p?.name || !p.value) continue;
      const key = p.name.trim();
      if (key in setup) continue;
      setup[key] = p.value;
      count++;
    }
  }

  return Object.keys(setup).length ? setup : undefined;
}

function buildPropertiesById(
  projectId: number | null,
  entities: Map<number, EntityInfo>,
  containedIds: Set<number>,
  definesByProps: { objectIds: number[]; psetId: number }[],
  propertySets: Map<number, ParsedPropertySet>,
  propertyValues: Map<number, ParsedProperty>,
  headerGroup: PropertyGroup,
  fileName: string,
): Record<number, PropertyGroup[]> {
  const psetsByObject = new Map<number, PropertyGroup[]>();
  for (const rel of definesByProps) {
    const pset = propertySets.get(rel.psetId);
    if (!pset) continue;
    const group = psetGroup(pset, propertyValues);
    if (!group) continue;
    for (const oid of rel.objectIds) {
      const list = psetsByObject.get(oid) ?? [];
      list.push(group);
      psetsByObject.set(oid, list);
    }
  }

  const targetIds = new Set<number>(psetsByObject.keys());
  if (projectId != null) targetIds.add(projectId);
  for (const id of containedIds) targetIds.add(id);
  for (const [id, ent] of entities) {
    if (ent.type === "IFCPROJECT" || isSpatialType(ent.type)) targetIds.add(id);
  }

  const out: Record<number, PropertyGroup[]> = {};
  for (const id of targetIds) {
    const ent = entities.get(id);
    if (!ent) continue;
    const groups: PropertyGroup[] = [];
    const specific = elementSpecificGroup(
      ent.type,
      ent.args,
      id === projectId ? fileName : undefined,
    );
    if (specific.rows.length) groups.push(specific);
    if (id === projectId && headerGroup.rows.length) groups.push(headerGroup);
    const location = locationGroup(ent.type, ent.args);
    if (location) groups.push(location);
    groups.push(...(psetsByObject.get(id) ?? []));
    if (groups.length) out[id] = groups;
  }
  return out;
}

export function detectIfcSchema(buffer: ArrayBuffer): string {
  return extractFileSchema(decodeIfcText(buffer.slice(0, 32_768)));
}

export function isIfc4x3Schema(schema: string): boolean {
  return resolveSchemaFamily(schema) === "ifc4x3";
}

/** Parse spatial hierarchy + MVD for any IFC2x3 / IFC4 / IFC4X3 file. */
export function parseSpatialHierarchy(buffer: ArrayBuffer): HierarchyResult {
  const text = decodeIfcText(buffer);
  const schema = extractFileSchema(text);
  const fileDescriptions = extractFileDescriptionStrings(text);
  const viewDefinition = fileDescriptions.find((d) => /viewdefinition/i.test(d)) ?? fileDescriptions[0] ?? "";
  const mvd = resolveMvd(fileDescriptions, schema);

  const entities = new Map<number, EntityInfo>();
  const childrenOf = new Map<number, number[]>();
  const propertySets = new Map<number, ParsedPropertySet>();
  const propertyValues = new Map<number, ParsedProperty>();
  const definesByProps: { objectIds: number[]; psetId: number }[] = [];
  let productCount = 0;
  const containedIds = new Set<number>();
  let projectId: number | null = null;

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("#")) continue;

    if (PRODUCT_LINE.test(trimmed)) productCount++;

    const entity = parseEntityLine(trimmed);
    if (entity) {
      entities.set(entity.id, entity);
      if (entity.type === "IFCPROJECT") projectId = entity.id;
    }

    if (trimmed.includes("IFCRELAGGREGATES")) {
      const agg = parseAggregateParent(trimmed);
      if (agg) addChildren(childrenOf, agg.parent, agg.children);
    }

    if (trimmed.includes("IFCRELCONTAINEDINSPATIALSTRUCTURE")) {
      const rel = parseContainedInSpatial(trimmed);
      if (rel) {
        addChildren(childrenOf, rel.parent, rel.children);
        for (const id of rel.children) containedIds.add(id);
      }
    }

    const pset = parsePropertySet(trimmed);
    if (pset) propertySets.set(pset.id, pset);

    const prop = parsePropertyValue(trimmed);
    if (prop) propertyValues.set(prop.id, prop);

    const relDef = parseDefinesByProperties(trimmed);
    if (relDef) definesByProps.push(relDef);
  }

  if (projectId == null) {
    for (const [id, e] of entities) {
      if (e.type === "IFCPROJECT") { projectId = id; break; }
    }
  }

  const containedCount = containedIds.size;
  const elementCount = containedCount || productCount;
  const family = resolveSchemaFamily(schema);
  const profile = resolveModelProfile(
    [...entities.values()].map((e) => e.type),
    family,
  );
  const treeRules = getTreeBuildRules(family, profile);
  const includeElements = shouldIncludeElements(treeRules, containedCount);

  const fileHeader = parseFileHeader(text);
  const headerGroup = fileHeaderGroup(fileHeader);
  const setup = collectProjectMetadata(projectId, definesByProps, propertySets, propertyValues);
  const propertiesById = buildPropertiesById(
    projectId,
    entities,
    containedIds,
    definesByProps,
    propertySets,
    propertyValues,
    headerGroup,
    fileHeader.fileName,
  );
  const tree = projectId != null
    ? buildTree(projectId, entities, childrenOf, treeRules, includeElements, new Set())
    : { id: -1, type: "IfcProject", name: "(empty)", guid: "", children: [] };

  return {
    tree,
    schema,
    elementCount,
    viewDefinition,
    mvd,
    setup,
    propertiesById,
  };
}
