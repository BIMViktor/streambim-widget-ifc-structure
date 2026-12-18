/** Decode ISO-10303-21 string escapes (\S\, \X\, \X2\) used in all IFC files. */
export function decodeIfcString(raw: string): string {
  if (!raw) return "";
  let result = "";
  let i = 0;
  while (i < raw.length) {
    if (raw[i] !== "\\") {
      result += raw[i++];
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const tag = raw[i];

    if (tag === "\\") {
      result += "\\";
      i++;
    } else if (tag === "'") {
      result += "'";
      i++;
    } else if (tag === "S" && raw[i + 1] === "\\" && i + 2 < raw.length) {
      result += String.fromCharCode(128 + raw.charCodeAt(i + 2));
      i += 3;
    } else if (tag === "X") {
      if (raw[i + 1] === "2" && raw[i + 2] === "\\") {
        i += 3;
        let hex = "";
        while (i < raw.length - 2) {
          if (raw[i] === "\\" && raw[i + 1] === "X" && raw[i + 2] === "0") break;
          hex += raw[i++];
        }
        i += 3;
        const units: number[] = [];
        for (let j = 0; j + 3 < hex.length; j += 4) {
          const code = parseInt(hex.slice(j, j + 4), 16);
          if (!Number.isNaN(code)) units.push(code);
        }
        if (units.length) result += String.fromCharCode(...units);
      } else if (raw[i + 1] === "\\" && i + 3 < raw.length) {
        i += 2;
        const byte = parseInt(raw.slice(i, i + 2), 16);
        if (!Number.isNaN(byte)) result += String.fromCharCode(byte);
        i += 2;
      } else {
        i++;
      }
    } else {
      result += tag;
      i++;
    }
  }
  return result;
}
