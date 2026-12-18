"use client";

import type {
  StreamBIMConnection,
  StreamBIMPickedObject,
} from "./streambim-api-types";

export type { StreamBIMConnection, StreamBIMPickedObject } from "./streambim-api-types";
export type {
  ObjectSearchQuery,
  StreamBIMFloor,
  StreamBIMWidgetCallbacks,
} from "./streambim-api-types";

export type ModelLayer = {
  id: string;
  name: string;
  buildingId?: string;
};

export async function connectToStreamBIM(
  onPickedObject?: (result: StreamBIMPickedObject) => void,
  timeoutMs = 5000
): Promise<StreamBIMConnection | null> {
  if (typeof window === "undefined" || !window.StreamBIM) return null;
  if (window.self === window.top) return null;
  try {
    const methods: Record<string, unknown> = {};
    if (onPickedObject) methods.pickedObject = onPickedObject;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
    const connect = window.StreamBIM.connectToParent(window.parent, methods)
      .then(() => window.StreamBIM!.API ?? null);
    return await Promise.race([connect, timeout]);
  } catch (e) {
    console.warn("[StreamBIM] connectToParent failed:", e);
    return null;
  }
}

export async function listIfcDocuments(api: StreamBIMConnection): Promise<ModelLayer[]> {
  try {
    const projectId = await api.getProjectId();
    const raw = await api.makeApiRequest({
      url: `/project-${projectId}/api/v1/v2/documents?filter[fileExtensions][]=ifc&filter[publishedIfc]=true`,
    });
    const data = JSON.parse(raw);
    const items: Record<string, unknown>[] = Array.isArray(data)
      ? data : Array.isArray(data?.data) ? data.data : [];
    return items.map((d) => {
      const attrs = (d.attributes ?? d) as Record<string, unknown>;
      return {
        id: String(d.id ?? ""),
        name: String(attrs.filename ?? attrs.name ?? attrs.title ?? `Document ${d.id}`),
        buildingId: attrs.buildingId ? String(attrs.buildingId) : undefined,
      };
    }).filter((l) => l.id && /\.ifc$/i.test(l.name));
  } catch (e) {
    console.warn("[StreamBIM] listIfcDocuments failed:", e);
    return [];
  }
}

/** Download IFC via time-limited link — do not log URL (contains token). */
export async function downloadIfcFromStreamBIM(
  api: StreamBIMConnection,
  layer: ModelLayer
): Promise<ArrayBuffer> {
  const projectId = await api.getProjectId();
  const raw = await api.makeApiRequest({
    url: `/project-${projectId}/api/v1/documents/${layer.id}/downloadlink`,
  });
  let downloadPath: string;
  try { downloadPath = JSON.parse(raw); } catch { downloadPath = raw.trim(); }
  const baseUrl = document.referrer ? new URL(document.referrer).origin : "https://app.streambim.com";
  const fullUrl = downloadPath.startsWith("http")
    ? downloadPath
    : `${baseUrl}/project-${projectId}/api/v1${downloadPath}`;
  const response = await fetch(fullUrl);
  if (!response.ok) throw new Error(`IFC download failed: ${response.status} ${response.statusText}`);
  return response.arrayBuffer();
}
