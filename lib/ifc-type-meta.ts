/** Canonical IFC product type + friendly group label + colors (shared parser + UI). */

/** Map variant IFC types onto one group key (IfcWallStandardCase → IFCWALL). */
const GROUP_KEY: Record<string, string> = {
  IFCWALLSTANDARDCASE: "IFCWALL",
  IFCWALLLEMENTEDCASE: "IFCWALL",
  IFCSLABSTANDARDCASE: "IFCSLAB",
  IFCBEAMSTANDARDCASE: "IFCBEAM",
  IFCCOLUMNSTANDARDCASE: "IFCCOLUMN",
  IFCMEMBERSTANDARDCASE: "IFCMEMBER",
  IFCPLATESTANDARDCASE: "IFCPLATE",
  IFCDOORSTANDARDCASE: "IFCDOOR",
  IFCWINDOWSTANDARDCASE: "IFCWINDOW",
  IFCCURTAINWALLTYPE: "IFCCURTAINWALL",
  IFCSTAIRFLIGHT: "IFCSTAIR",
  IFCSTAIR: "IFCSTAIR",
  IFCROOF: "IFCROOF",
  IFCCHIMNEY: "IFCCHIMNEY",
  IFCFURNISHINGELEMENT: "IFCFURNISHINGELEMENT",
  IFCFLOWTERMINAL: "IFCFLOWTERMINAL",
  IFCFLOWSEGMENT: "IFCFLOWSEGMENT",
  IFCFLOWCONTROLLER: "IFCFLOWCONTROLLER",
  IFCFLOWFITTING: "IFCFLOWFITTING",
  IFCFLOWMOVINGDEVICE: "IFCFLOWMOVINGDEVICE",
  IFCFLOWSTORAGEDEVICE: "IFCFLOWSTORAGEDEVICE",
  IFCFLOWTREATMENTDEVICE: "IFCFLOWTREATMENTDEVICE",
  IFCLIGHTFIXTURE: "IFCLIGHTFIXTURE",
  IFCELECTRICDISTRIBUTIONBOARD: "IFCELECTRICDISTRIBUTIONBOARD",
  IFCSANITARYTERMINAL: "IFCSANITARYTERMINAL",
  IFCBUILDINGELEMENTPROXY: "IFCBUILDINGELEMENTPROXY",
  IFCOPENINGELEMENT: "IFCOPENINGELEMENT",
  IFCBUILDINGELEMENTPART: "IFCBUILDINGELEMENTPART",
  IFCDISCRETEACCESSORY: "IFCDISCRETEACCESSORY",
  IFCMECHANICALFASTENER: "IFCMECHANICALFASTENER",
  IFCSENSOR: "IFCSENSOR",
  IFCGEOMODEL: "IFCGEOMODEL",
  IFCDISTRIBUTIONCHAMBERELEMENT: "IFCDISTRIBUTIONCHAMBERELEMENT",
  IFCELEMENTASSEMBLY: "IFCELEMENTASSEMBLY",
  IFCEARTHWORKSFILL: "IFCEARTHWORKSFILL",
  IFCPAVEMENT: "IFCPAVEMENT",
  IFCENERGYCONVERSIONDEVICE: "IFCENERGYCONVERSIONDEVICE",
  IFCBUILDINGSYSTEM: "IFCBUILDINGSYSTEM",
  IFCDISTRIBUTIONSYSTEM: "IFCDISTRIBUTIONSYSTEM",
  IFCSTRUCTURALANALYSISMODEL: "IFCSTRUCTURALANALYSISMODEL",
};

const GROUP_LABELS: Record<string, string> = {
  IFCBEAM: "Beams",
  IFCWALL: "Walls",
  IFCSLAB: "Slabs",
  IFCFOOTING: "Footings",
  IFCBUILDINGELEMENTPROXY: "Proxies",
  IFCCOLUMN: "Columns",
  IFCDUCTSEGMENT: "Ducts",
  IFCRAILING: "Railings",
  IFCSTAIR: "Stairs",
  IFCPIPESEGMENT: "Pipes",
  IFCCOVERING: "Coverings",
  IFCPLATE: "Plates",
  IFCMEMBER: "Members",
  IFCCURTAINWALL: "Curtain Walls",
  IFCDOOR: "Doors",
  IFCWINDOW: "Windows",
  IFCRAMP: "Ramps",
  IFCPILE: "Piles",
  IFCROOF: "Roofs",
  IFCCHIMNEY: "Chimneys",
  IFCFURNISHINGELEMENT: "Furniture",
  IFCFLOWTERMINAL: "Flow Terminals",
  IFCFLOWSEGMENT: "Flow Segments",
  IFCFLOWCONTROLLER: "Flow Controllers",
  IFCFLOWFITTING: "Flow Fittings",
  IFCFLOWMOVINGDEVICE: "Flow Moving Devices",
  IFCFLOWSTORAGEDEVICE: "Flow Storage",
  IFCFLOWTREATMENTDEVICE: "Flow Treatment",
  IFCLIGHTFIXTURE: "Light Fixtures",
  IFCELECTRICDISTRIBUTIONBOARD: "Distribution Boards",
  IFCSANITARYTERMINAL: "Sanitary Terminals",
  IFCOPENINGELEMENT: "Openings",
  IFCBUILDINGELEMENTPART: "Parts",
  IFCDISCRETEACCESSORY: "Accessories",
  IFCMECHANICALFASTENER: "Fasteners",
  IFCSENSOR: "Sensors",
  IFCGEOMODEL: "Geo models",
  IFCDISTRIBUTIONCHAMBERELEMENT: "Chambers",
  IFCELEMENTASSEMBLY: "Assemblies",
  IFCEARTHWORKSFILL: "Earthworks fills",
  IFCPAVEMENT: "Pavements",
  IFCENERGYCONVERSIONDEVICE: "Energy devices",
  IFCBUILDINGSYSTEM: "Building systems",
  IFCDISTRIBUTIONSYSTEM: "Distribution systems",
  IFCSTRUCTURALANALYSISMODEL: "Structural models",
};

/** Dot colors by canonical IfcType name (inline hex). */
export const TYPE_DOT_COLOR: Record<string, string> = {
  IfcProject: "#c5d100",
  IfcSite: "#34d399",
  IfcBuilding: "#38bdf8",
  IfcBridge: "#38bdf8",
  IfcRoad: "#38bdf8",
  IfcRailway: "#38bdf8",
  IfcFacility: "#38bdf8",
  IfcMarineFacility: "#38bdf8",
  IfcBuildingStorey: "#a78bfa",
  IfcBridgePart: "#a78bfa",
  IfcRoadPart: "#a78bfa",
  IfcRailwayPart: "#a78bfa",
  IfcFacilityPart: "#a78bfa",
  IfcMarinePart: "#a78bfa",
  IfcAlignment: "#fb923c",
  IfcSpace: "#facc15",
  IfcZone: "#eab308",
  IfcBeam: "#fbbf24",
  IfcWall: "#fb7185",
  IfcSlab: "#22d3ee",
  IfcFooting: "#a8a29e",
  IfcColumn: "#fdba74",
  IfcPlate: "#818cf8",
  IfcMember: "#a3e635",
  IfcBuildingElementProxy: "#e879f9",
  IfcRailing: "#f472b6",
  IfcStair: "#fde047",
  IfcDuctSegment: "#2dd4bf",
  IfcPipeSegment: "#6ee7b7",
  IfcDoor: "#60a5fa",
  IfcWindow: "#7dd3fc",
  IfcCovering: "#a3a3a3",
  IfcPile: "#d6d3d1",
  IfcRamp: "#fb923c",
  IfcCurtainWall: "#c4b5fd",
  IfcRoof: "#78716c",
  IfcFurnishingElement: "#d97706",
  IfcFlowTerminal: "#14b8a6",
  IfcFlowSegment: "#14b8a6",
  IfcLightFixture: "#fbbf24",
  IfcChimney: "#57534e",
  IfcOpeningElement: "#64748b",
  /** Virtual tree nodes (Spaces folder / room leaves). */
  IfcGroup: "#94a3b8",
  IfcElement: "#94a3b8",
};

/** Common tokens in IFC compound type names (vendor-neutral fallback splitter). */
const IFC_TYPE_WORDS = [
  "DISTRIBUTION", "CHAMBER", "CONVERSION", "STRUCTURAL", "ANALYSIS", "EARTHWORKS",
  "STANDARD", "TERMINAL", "CONTROLLER", "TREATMENT", "STORAGE", "MOVING", "SEGMENT",
  "ASSEMBLY", "PAVEMENT", "BUILDING", "ELEMENT", "FACILITY", "PROXY", "OPENING",
  "FURNISHING", "DISCRETE", "MECHANICAL", "SANITARY", "ELECTRIC", "ENERGY",
  "SYSTEM", "MODEL", "GEO", "SENSOR", "DEVICE", "PART", "CASE", "FLOW", "FILL",
  "ROOF", "WALL", "BEAM", "SLAB", "PIPE", "DUCT", "RAIL", "LIGHT", "PLATE",
  "MEMBER", "COLUMN", "FOOTING", "COVERING", "RAILING", "STAIR", "WINDOW", "DOOR",
  "RAMP", "PILE", "CHIMNEY", "ACCESSORY", "FASTENER", "CURTAIN", "COMMON",
];

function titleWord(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Split IFC run-on type tail (GEOMODEL, DISTRIBUTIONCHAMBERELEMENT) into words. */
function splitIfcTypeTail(tail: string): string[] {
  const upper = tail.toUpperCase();
  const words: string[] = [];
  let rest = upper;
  const tokens = [...IFC_TYPE_WORDS].sort((a, b) => b.length - a.length);
  while (rest.length > 0) {
    let matched = false;
    for (const token of tokens) {
      if (rest.startsWith(token)) {
        words.push(titleWord(token));
        rest = rest.slice(token.length);
        matched = true;
        break;
      }
    }
    if (!matched) {
      words.push(titleWord(rest));
      break;
    }
  }
  return words;
}

function pluralizeLabel(label: string): string {
  if (!label) return label;
  if (label.endsWith("s") || label.endsWith("S")) return label;
  const parts = label.split(" ");
  const last = parts[parts.length - 1] ?? label;
  if (last.endsWith("y") && last.length > 1 && !/[aeiou]y$/i.test(last)) {
    parts[parts.length - 1] = last.slice(0, -1) + "ies";
    return parts.join(" ");
  }
  if (last.endsWith("s") || last.endsWith("x") || last.endsWith("ch") || last.endsWith("sh")) {
    parts[parts.length - 1] = last + "es";
    return parts.join(" ");
  }
  parts[parts.length - 1] = last + "s";
  return parts.join(" ");
}

/** Human-readable plural group name for any IFC product type. */
export function friendlyGroupLabel(ifcType: string): string {
  const key = canonicalGroupKey(ifcType);
  if (GROUP_LABELS[key]) return GROUP_LABELS[key];
  const tail = key.startsWith("IFC") ? key.slice(3) : key;
  const words = splitIfcTypeTail(tail);
  return pluralizeLabel(words.join(" "));
}

/** True for spatial structure entities in any IFC schema (building + infra). */
export function isIfcSpatialEntityType(type: string): boolean {
  const t = type.toUpperCase();
  if (
    t === "IFCPROJECT" || t === "IFCSITE" || t === "IFCBUILDING" || t === "IFCBUILDINGSTOREY"
    || t === "IFCSPACE" || t === "IFCZONE" || t === "IFCSPATIALZONE"
    || t === "IFCEXTERNALSPATIALELEMENT" || t === "IFCALIGNMENT"
  ) return true;
  if (/^IFC(BRIDGE|ROAD|RAILWAY|FACILITY|MARINE)(?:FACILITY)?$/.test(t)) return true;
  if (/^IFCFACILITYPART/.test(t)) return true;
  if (/^IFC(BRIDGE|ROAD|RAILWAY|MARINE)PART/.test(t)) return true;
  return false;
}

export function canonicalGroupKey(ifcType: string): string {
  const t = ifcType.toUpperCase();
  return GROUP_KEY[t] ?? t;
}

/** Build IFC2x3-style UPPERCASE → IfcPascalCase lookup from color keys. */
const IFC_TYPE_BY_UPPER: Record<string, string> = {};
for (const name of Object.keys(TYPE_DOT_COLOR)) {
  IFC_TYPE_BY_UPPER[("IFC" + name.slice(3)).toUpperCase()] = name;
  IFC_TYPE_BY_UPPER[name.toUpperCase()] = name;
}

export function toIfcType(type: string): string {
  const upper = type.toUpperCase();
  if (IFC_TYPE_BY_UPPER[upper]) return IFC_TYPE_BY_UPPER[upper];
  if (/^Ifc/.test(type)) return type;
  return type.replace(/^IFC/i, "Ifc");
}

export function canonicalIfcTypeName(ifcType: string): string {
  return toIfcType(canonicalGroupKey(ifcType));
}

export function groupLabel(ifcType: string): string {
  return friendlyGroupLabel(ifcType);
}

export const NEUTRAL_DOT = "#64748b";
export const NEUTRAL_LABEL = "#cbd5e1";

/** Spatial levels that receive hierarchy colors (down to *Part levels). */
export function isSpatialLevelType(ifcType: string): boolean {
  const t = toIfcType(ifcType);
  if (
    t === "IfcProject" || t === "IfcSite" || t === "IfcBuilding"
    || t === "IfcBridge" || t === "IfcRoad" || t === "IfcRailway"
    || t === "IfcFacility" || t === "IfcMarineFacility"
    || t === "IfcBuildingStorey"
  ) return true;
  if (/^IfcFacilityPart/i.test(t)) return true;
  if (/^Ifc(Bridge|Road|Railway|Marine)Part/i.test(t)) return true;
  return false;
}

/** Color for spatial levels only; null for groups, products, spaces. */
export function spatialLevelColor(ifcType: string): string | null {
  if (!isSpatialLevelType(ifcType)) return null;
  const t = toIfcType(ifcType);
  if (/^IfcFacilityPart/i.test(t)) return TYPE_DOT_COLOR.IfcFacilityPart ?? null;
  if (/^Ifc(Bridge|Road|Railway|Marine)Part/i.test(t)) {
    const root = t.match(/^Ifc(Bridge|Road|Railway|Marine)Part/i)?.[1];
    if (root) return TYPE_DOT_COLOR[`Ifc${root}Part` as keyof typeof TYPE_DOT_COLOR] ?? null;
  }
  return TYPE_DOT_COLOR[t as keyof typeof TYPE_DOT_COLOR] ?? null;
}
