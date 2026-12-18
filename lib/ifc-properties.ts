import { decodeIfcString } from "./ifc-step-string";
import type { PropertyGroup, PropertyRow } from "./hierarchy-types";
import { isIfcSpatialEntityType, toIfcType } from "./ifc-type-meta";

export type ParsedProperty = { id: number; name: string; value: string; unit?: string };
export type ParsedPropertySet = { id: number; name: string; props: number[] };
export type DefinesByProperties = { objectIds: number[]; psetId: number };

export type FileHeaderInfo = {
  fileName: string;
  timeStamp: string;
  author: string;
  organization: string;
  preprocessorVersion: string;
  originatingSystem: string;
  authorization: string;
  descriptions: string[];
  implementationLevel: string;
  schema: string;
};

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
      if (line[i] === "'") {
        if (line[i + 1] === "'") { raw += "'"; i += 2; continue; }
        break;
      }
      raw += line[i++];
    }
    out.push(decodeIfcString(raw));
    if (line[i] === "'") i++;
  }
  return out;
}

export function splitStepArgs(args: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr = false;
  let start = 0;
  for (let i = 0; i < args.length; i++) {
    const ch = args[i];
    if (inStr) {
      if (ch === "'" && args[i + 1] === "'") { i++; continue; }
      if (ch === "'") inStr = false;
      continue;
    }
    if (ch === "'") inStr = true;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(args.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(args.slice(start).trim());
  return parts;
}

export function parseRefList(raw: string): number[] {
  const ids: number[] = [];
  for (const m of raw.matchAll(/#(\d+)/g)) ids.push(Number(m[1]));
  return ids;
}

function unquoteArg(arg: string | undefined): string {
  if (!arg) return "";
  const t = arg.trim();
  if (!t || t === "$" || t === "*") return "";
  if (/^\.[A-Z0-9_]+\.$/i.test(t)) return t.slice(1, -1);
  if (t.startsWith("'")) {
    const inner = t.endsWith("'") ? t.slice(1, -1) : t.slice(1);
    return decodeIfcString(inner.replace(/''/g, "'"));
  }
  return t;
}

function parseTypedValue(arg: string | undefined): string {
  if (!arg) return "";
  const t = arg.trim();
  if (!t || t === "$" || t === "*") return "";
  if (t === ".T.") return "true";
  if (t === ".F.") return "false";
  if (t === ".U.") return "unknown";
  if (/^\.[A-Z0-9_]+\.$/i.test(t)) return t.slice(1, -1);

  const typed = t.match(/^([A-Z][A-Z0-9_]*)\s*\(\s*([\s\S]*)\s*\)$/i);
  if (typed) {
    const inner = typed[2].trim();
    if (inner === ".T.") return "true";
    if (inner === ".F.") return "false";
    if (inner.startsWith("'")) return unquoteArg(inner);
    return inner;
  }
  if (t.startsWith("'")) return unquoteArg(t);
  return t;
}

function entityArgString(line: string): string {
  const open = line.indexOf("(");
  const close = line.lastIndexOf(")");
  if (open < 0 || close <= open) return "";
  return line.slice(open + 1, close);
}

export function parsePropertySet(line: string): ParsedPropertySet | null {
  if (!/^#\d+\s*=\s*IFCPROPERTYSET\s*\(/i.test(line)) return null;
  const parts = splitStepArgs(entityArgString(line));
  if (parts.length < 5) return null;
  const idMatch = line.match(/^#(\d+)/);
  if (!idMatch) return null;
  const name = unquoteArg(parts[2]);
  return { id: Number(idMatch[1]), name, props: parseRefList(parts[4]) };
}

export function parsePropertyValue(line: string): ParsedProperty | null {
  if (!/^#\d+\s*=\s*IFCPROPERTYSINGLEVALUE\s*\(/i.test(line)) return null;
  const parts = splitStepArgs(entityArgString(line));
  if (parts.length < 3) return null;
  const idMatch = line.match(/^#(\d+)/);
  if (!idMatch) return null;
  const name = unquoteArg(parts[0]);
  if (!name) return null;
  const value = parseTypedValue(parts[2]);
  const unit = unquoteArg(parts[3]);
  return { id: Number(idMatch[1]), name, value, unit: unit || undefined };
}

export function parseDefinesByProperties(line: string): DefinesByProperties | null {
  if (!/^#\d+\s*=\s*IFCRELDEFINESBYPROPERTIES\s*\(/i.test(line)) return null;
  const parts = splitStepArgs(entityArgString(line));
  if (parts.length < 6) return null;
  const objectIds = parseRefList(parts[4]);
  const psetMatch = parts[5].match(/#(\d+)/);
  if (!psetMatch || !objectIds.length) return null;
  return { objectIds, psetId: Number(psetMatch[1]) };
}

function extractHeaderCall(text: string, name: string): string {
  const re = new RegExp(`${name}\\s*\\(`, "i");
  const m = text.match(re);
  if (!m || m.index == null) return "";
  const start = m.index + m[0].length;
  let depth = 1;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "'" && text[i + 1] === "'") { i++; continue; }
      if (ch === "'") inStr = false;
      continue;
    }
    if (ch === "'") inStr = true;
    else if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return text.slice(start, i);
    }
  }
  return "";
}

export function parseFileHeader(text: string): FileHeaderInfo {
  const header = text.slice(0, Math.min(text.length, 32_768));
  const descBlock = extractHeaderCall(header, "FILE_DESCRIPTION");
  const nameBlock = extractHeaderCall(header, "FILE_NAME");
  const schemaBlock = extractHeaderCall(header, "FILE_SCHEMA");

  const descParts = splitStepArgs(descBlock);
  const nameParts = splitStepArgs(nameBlock);
  const schemaParts = splitStepArgs(schemaBlock);
  const descriptions = extractQuotedStrings(descParts[0] ?? "");
  const authors = extractQuotedStrings(nameParts[2] ?? "").filter(Boolean);
  const orgs = extractQuotedStrings(nameParts[3] ?? "").filter(Boolean);

  return {
    fileName: unquoteArg(nameParts[0]),
    timeStamp: unquoteArg(nameParts[1]),
    author: authors.join(", "),
    organization: orgs.join(", "),
    preprocessorVersion: unquoteArg(nameParts[4]),
    originatingSystem: unquoteArg(nameParts[5]),
    authorization: unquoteArg(nameParts[6]),
    descriptions,
    implementationLevel: unquoteArg(descParts[1]),
    schema: extractQuotedStrings(schemaParts[0] ?? "")[0] ?? unquoteArg(schemaParts[0]),
  };
}

export function fileHeaderGroup(header: FileHeaderInfo): PropertyGroup {
  const rows: PropertyRow[] = [];
  const add = (name: string, value: string) => {
    if (value) rows.push({ name, value });
  };
  for (const desc of header.descriptions) add("Description", desc);
  add("Implementation Level", header.implementationLevel);
  add("Originating System", header.originatingSystem);
  add("Preprocessor Version", header.preprocessorVersion);
  add("Schema Identifiers", header.schema);
  add("Time Stamp", header.timeStamp);
  add("Author", header.author);
  add("Organization", header.organization);
  add("Authorization", header.authorization);
  return { name: "File Header", rows };
}

function formatCompoundAngle(arg: string, hemiPos: string, hemiNeg: string): string {
  const nums = [...arg.matchAll(/-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g)].map(Number);
  if (nums.length < 3) return unquoteArg(arg);
  const [d, m, s, millionths = 0] = nums;
  const negative = d < 0 || m < 0 || s < 0 || millionths < 0;
  const sec = Math.abs(s) + Math.abs(millionths) / 1_000_000;
  const hemi = negative ? hemiNeg : hemiPos;
  return `${Math.abs(d)}° ${Math.abs(m)}' ${sec.toFixed(4)}" ${hemi}`;
}

function addRow(rows: PropertyRow[], name: string, value: string, unit?: string) {
  if (value === undefined || value === null || value === "") return;
  rows.push(unit ? { name, value, unit } : { name, value });
}

export function elementSpecificGroup(
  type: string,
  args: string[],
  fileName?: string,
): PropertyGroup {
  const rows: PropertyRow[] = [];
  if (fileName) addRow(rows, "FileName", fileName);
  addRow(rows, "Guid", unquoteArg(args[0]));
  addRow(rows, "IfcEntity", toIfcType(type));
  addRow(rows, "Name", unquoteArg(args[2]));
  addRow(rows, "Description", unquoteArg(args[3]));
  addRow(rows, "ObjectType", unquoteArg(args[4]));

  const upper = type.toUpperCase();
  if (upper === "IFCPROJECT") {
    addRow(rows, "LongName", unquoteArg(args[5]));
    addRow(rows, "Phase", unquoteArg(args[6]));
  } else if (isIfcSpatialEntityType(type)) {
    addRow(rows, "LongName", unquoteArg(args[7]));
    addRow(rows, "CompositionType", unquoteArg(args[8]));
  } else {
    addRow(rows, "Tag", unquoteArg(args[7]));
  }
  return { name: "Element Specific", rows };
}

export function locationGroup(type: string, args: string[]): PropertyGroup | null {
  if (type.toUpperCase() !== "IFCSITE") return null;
  const rows: PropertyRow[] = [];
  const lat = args[9]?.trim();
  const lon = args[10]?.trim();
  const elev = args[11]?.trim();
  if (lat && lat !== "$") addRow(rows, "RefLatitude", formatCompoundAngle(lat, "N", "S"));
  if (lon && lon !== "$") addRow(rows, "RefLongitude", formatCompoundAngle(lon, "E", "W"));
  if (elev && elev !== "$") addRow(rows, "RefElevation", parseTypedValue(elev));
  addRow(rows, "LandTitleNumber", unquoteArg(args[12]));
  return rows.length ? { name: "Location", rows } : null;
}

export function psetGroup(
  pset: ParsedPropertySet,
  values: Map<number, ParsedProperty>,
): PropertyGroup | null {
  const rows: PropertyRow[] = [];
  for (const pid of pset.props) {
    const p = values.get(pid);
    if (!p?.name) continue;
    rows.push({ name: p.name, value: p.value ?? "", unit: p.unit });
  }
  if (!rows.length) return null;
  return { name: pset.name || "PropertySet", rows };
}
