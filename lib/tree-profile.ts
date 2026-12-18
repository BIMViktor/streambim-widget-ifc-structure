/**
 * Schema-aware tree profiles.
 *
 * Unified tree shape (all schemas):
 *   Project → Site → [Facility] → [Storey | BridgePart | …] → Type groups → Elements
 *
 * Differences are only in which spatial levels are shown vs hoisted.
 */

export type SchemaFamily = "ifc2x3" | "ifc4" | "ifc4x3";

/** Building (Revit/ArchiCAD) vs infrastructure (TRV bridge/road). */
export type ModelProfile = "building" | "infrastructure" | "mixed";

export type TreeBuildRules = {
  family: SchemaFamily;
  profile: ModelProfile;
  /** Elements inside these spatial types roll up to the parent (not shown as own level). */
  hoistSpatialTypes: ReadonlySet<string>;
  /** These spatial types are listed under their parent (e.g. IfcSpace under storey). */
  showSpatialTypes: ReadonlySet<string>;
  elementThreshold: number;
};

const HOIST_ZONE_ONLY = new Set(["IFCZONE"]);
const HOIST_ROOM_LIKE = new Set(["IFCSPACE", "IFCZONE"]);
const SHOW_SPACE = new Set(["IFCSPACE"]);

const INFRA_ROOT_TYPES = new Set([
  "IFCBRIDGE", "IFCROAD", "IFCRAILWAY", "IFCMARINEFACILITY", "IFCFACILITY",
]);

const BUILDING_ROOT_TYPES = new Set(["IFCBUILDING", "IFCBUILDINGSTOREY"]);

export function resolveSchemaFamily(schema: string): SchemaFamily {
  const s = schema.toUpperCase();
  if (s.includes("IFC4X3")) return "ifc4x3";
  if (s.includes("IFC4")) return "ifc4";
  return "ifc2x3";
}

/** Infer building vs infrastructure from spatial entities in the file. */
export function resolveModelProfile(
  entityTypes: Iterable<string>,
  family: SchemaFamily,
): ModelProfile {
  let hasBuilding = false;
  let hasInfra = false;

  for (const type of entityTypes) {
    const t = type.toUpperCase();
    if (BUILDING_ROOT_TYPES.has(t)) hasBuilding = true;
    if (INFRA_ROOT_TYPES.has(t)) hasInfra = true;
    if (/^IFC(BRIDGE|ROAD|RAILWAY|MARINE)PART$/.test(t)) hasInfra = true;
  }

  if (hasInfra && !hasBuilding) return "infrastructure";
  if (hasBuilding && !hasInfra) return "building";
  if (hasInfra && hasBuilding) return "mixed";
  return family === "ifc4x3" ? "infrastructure" : "building";
}

const THRESHOLD_BUILDING = 15_000;
const THRESHOLD_INFRA = 5_000;
const THRESHOLD_MIXED = 8_000;

/** Rules for building the hierarchy tree from parsed IFC relations. */
export function getTreeBuildRules(
  family: SchemaFamily,
  profile: ModelProfile,
): TreeBuildRules {
  const elementThreshold =
    profile === "building" ? THRESHOLD_BUILDING
    : profile === "mixed" ? THRESHOLD_MIXED
    : THRESHOLD_INFRA;

  return {
    family,
    profile,
    hoistSpatialTypes: profile === "building" ? HOIST_ZONE_ONLY : HOIST_ROOM_LIKE,
    showSpatialTypes: profile === "building" ? SHOW_SPACE : new Set<string>(),
    elementThreshold,
  };
}

export function shouldIncludeElements(
  rules: TreeBuildRules,
  containedProductCount: number,
): boolean {
  if (rules.family !== "ifc4x3") return true;
  return containedProductCount <= rules.elementThreshold;
}

/** Human-readable label for debugging / future UI. */
export function describeTreeProfile(rules: TreeBuildRules): string {
  const fam =
    rules.family === "ifc2x3" ? "IFC2x3"
    : rules.family === "ifc4" ? "IFC4"
    : "IFC4X3";
  const prof =
    rules.profile === "building" ? "building"
    : rules.profile === "infrastructure" ? "infrastructure"
    : "mixed";
  return `${fam} · ${prof}`;
}
