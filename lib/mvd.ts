export type MvdInfo = {
  code: string;
  label: string;
  raw?: string;
  source: "header" | "unknown";
};

function extractQuotedStrings(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "'") continue;
    let j = i + 1;
    let value = "";
    while (j < text.length) {
      const ch = text[j];
      if (ch === "\\" && j + 1 < text.length) {
        value += text[j + 1];
        j += 2;
        continue;
      }
      if (ch === "'") break;
      value += ch;
      j++;
    }
    out.push(value);
    i = j;
  }
  return out;
}

/** All description strings from FILE_DESCRIPTION in the IFC header. */
export function extractFileDescriptionStrings(text: string): string[] {
  const header = text.slice(0, Math.min(text.length, 32_768));
  const m = header.match(/FILE_DESCRIPTION\s*\(\s*\(([\s\S]*?)\)\s*,\s*'[\d;]+'\s*\)/i);
  if (!m) return [];
  const inner = m[1].trim();
  if (!inner || inner === "$") return [];
  return extractQuotedStrings(inner).filter((s) => s.length > 0);
}

export function extractFileSchema(text: string): string {
  const header = text.slice(0, Math.min(text.length, 32_768));
  const m = header.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  return m?.[1] ?? "IFC4";
}

function parseMvdVersion(raw: string, fallback: string): string {
  const fromVersion = raw.match(/version\s+(\d+(?:\.\d+)?)/i)?.[1];
  if (fromVersion) return fromVersion;
  const fromSuffix = raw.match(/[_\s-]v?(\d+(?:\.\d+)?)\s*(?:\]|$)/i)?.[1];
  if (fromSuffix) return fromSuffix;
  return fallback;
}

/** Resolve buildingSMART MVD from header ViewDefinition + FILE_SCHEMA. */
export function resolveMvd(descriptions: string[], schema: string): MvdInfo {
  const viewDef = descriptions.find((d) => /viewdefinition/i.test(d)) ?? descriptions[0] ?? "";
  const raw = viewDef.trim();
  const schemaUp = schema.toUpperCase();
  const isIfc4 = /IFC4/.test(schemaUp) && !/IFC4X3/.test(schemaUp);
  const isIfc4x3 = /IFC4X3/.test(schemaUp);
  const isIfc2x3 = /IFC2X3/.test(schemaUp);

  if (!raw) {
    return { code: "—", label: "MVD not declared in file header", source: "unknown" };
  }

  if (/not\s*specified/i.test(raw)) {
    return { code: "—", label: "MVD not specified by exporter", raw, source: "unknown" };
  }

  const normalized = raw
    .replace(/ViewDefinition\s*[\[\(]?\s*/i, "")
    .replace(/[\]\)]/g, "")
    .trim();

  // Design Transfer View (IFC4)
  if (/designtransferview/i.test(raw)) {
    const ver = parseMvdVersion(raw, "1.0");
    return {
      code: ver === "1.0" ? "DTV1.0" : `DTV${ver}`,
      label: `Design Transfer View ${ver}`,
      raw,
      source: "header",
    };
  }

  // Reference View (IFC4 / IFC4X3)
  if (/referenceview/i.test(raw)) {
    const ver = parseMvdVersion(raw, isIfc4 ? "1.2" : "");
    if (isIfc4) {
      return {
        code: ver === "1.2" ? "RV1.2" : `RV${ver}`,
        label: `Reference View ${ver} (IFC4)`,
        raw,
        source: "header",
      };
    }
    if (isIfc4x3) {
      return {
        code: "RV",
        label: "Reference View (IFC4X3)",
        raw,
        source: "header",
      };
    }
    return {
      code: ver ? `RV${ver}` : "RV",
      label: ver ? `Reference View ${ver}` : "Reference View",
      raw,
      source: "header",
    };
  }

  // Coordination View (IFC2x3 primary, also legacy IFC4 exports)
  if (/coordinationview/i.test(raw)) {
    const ver = parseMvdVersion(raw, isIfc2x3 ? "2.0" : "2.0");
    const code = ver === "2.0" ? "CV2.0" : ver === "1.0" ? "CV1.0" : `CV${ver}`;
    const schemaNote = isIfc2x3 ? " (IFC2x3)" : isIfc4 ? " (IFC4)" : "";
    return {
      code,
      label: `Coordination View ${ver}${schemaNote}`,
      raw,
      source: "header",
    };
  }

  // Coordination View with surface geometry (IFC2x3 subset)
  if (/surfacegeometry|surfacemodel/i.test(raw)) {
    return {
      code: "CV2.0-SG",
      label: "Coordination View 2.0 (Surface Geometry)",
      raw,
      source: "header",
    };
  }

  // Other published MVDs
  if (/basicfmhandoverview|fmhandover/i.test(raw)) {
    return { code: "FM", label: "Basic FM Handover View", raw, source: "header" };
  }
  if (/quantitytakeoffview|qto/i.test(raw)) {
    return { code: "QTO", label: "Quantity Take Off View", raw, source: "header" };
  }
  if (/structuralanalysisview/i.test(raw)) {
    return { code: "SA", label: "Structural Analysis View", raw, source: "header" };
  }

  return {
    code: "—",
    label: normalized || raw,
    raw,
    source: "header",
  };
}

export function resolveMvdFromHeader(text: string, schema?: string): MvdInfo {
  const resolvedSchema = schema ?? extractFileSchema(text);
  return resolveMvd(extractFileDescriptionStrings(text), resolvedSchema);
}

/** buildingSMART Model View Definition codes → full names (hover lookup). */
export const MVD_LOOKUP: Record<string, string> = {
  RV: "Reference View (IFC4X3)",
  "RV1.2": "Reference View 1.2 (IFC4)",
  "CV2.0": "Coordination View 2.0",
  "CV1.0": "Coordination View 1.0",
  "CV2.0-SG": "Coordination View 2.0 (Surface Geometry)",
  "DTV1.0": "Design Transfer View 1.0",
  FM: "Basic FM Handover View",
  QTO: "Quantity Take Off View",
  SA: "Structural Analysis View",
};

/** Short MVD code for header, e.g. "RV" or "CV2.0". Empty when not declared. */
export function formatMvdCode(mvd?: MvdInfo): string {
  if (!mvd || mvd.source === "unknown" || mvd.code === "—") return "";
  return mvd.code;
}

/** Tooltip text when hovering an MVD code in the header. */
export function formatMvdTooltip(mvd?: MvdInfo): string {
  const code = formatMvdCode(mvd);
  if (!code) return "";
  if (mvd?.label && mvd.source === "header") {
    const cleaned = mvd.label.replace(/\s*\(IFC[^)]+\)\s*$/i, "").trim();
    if (cleaned) return cleaned;
  }
  return MVD_LOOKUP[code] ?? code;
}

/** Full label for detail panels, e.g. "Reference View (RV)". Empty when not declared. */
export function formatMvdLabel(mvd?: MvdInfo): string {
  if (!mvd || mvd.source === "unknown" || mvd.code === "—") return "";
  const name = mvd.label.replace(/\s*\(IFC[^)]+\)\s*$/i, "").trim();
  return `${name} (${mvd.code})`;
}

export function resolveMvdFromViewDefinition(viewDefinition: string | undefined, schema: string): MvdInfo {
  return resolveMvd(viewDefinition ? [viewDefinition] : [], schema);
}
