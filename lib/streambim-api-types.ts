/**
 * StreamBIM Widget API types (v3).
 * Source: https://github.com/streambim/streambim-widget-api README
 *
 * Keep in sync across widgets. Do not add secrets here.
 */

export type Vec3 = [number, number, number];

export type StreamBIMPickedObject = {
  guid: string;
  point?: Vec3;
};

export type StreamBIMFloor = {
  id: string;
  name: string;
  elevation: number;
};

export type CameraState = {
  position?: Vec3;
  target?: Vec3;
  up?: Vec3;
  [key: string]: unknown;
};

export type ObjectSearchRule = {
  buildingId: string;
  psetName?: string;
  propKey: string;
  propValue: string;
  operator?: string;
};

/** Simple key/value search or structured IFC rules. */
export type ObjectSearchQuery =
  | { key: string; value: string; limit?: number }
  | {
      filter: { rules: ObjectSearchRule[][] };
      page?: { limit: number; skip: number };
      sort?: { field: string; descending: boolean };
    };

export type MakeApiRequestOptions = {
  url: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  accept?: string;
  contentType?: string;
};

export type SearchVisualizationMode = "HIDDEN" | "FADED" | "ORIGINAL";

export type StreamBIMWidgetCallbacks = {
  pickedObject?: (result: StreamBIMPickedObject) => void;
  spacesChanged?: (guids: string[]) => void;
  floorChanged?: (floorId: string) => void;
  cameraChanged?: (cameraState: CameraState) => void;
  beforeInit?: () => void | Promise<void>;
};

/**
 * Full widget API proxy (`StreamBIM.API` after connectToParent).
 * All methods return Promises. Errors reject with `{ code: string; detail?: unknown }`.
 */
export type StreamBIMConnection = {
  // Project & user
  getProjectId(): Promise<string>;
  getUserEmail(): Promise<string>;
  getBuildingId(): Promise<string>;

  // Camera & viewport
  getCameraState(): Promise<CameraState>;
  setCameraState(state: CameraState): Promise<void>;
  setCameraPosition(position: Vec3): Promise<void>;
  getViewportState(): Promise<unknown>;
  setViewportState(state: unknown): Promise<void>;
  applyViewpoint(viewpoint: unknown): Promise<void>;

  // Navigation
  gotoObject(guid: string): Promise<void>;
  gotoSpace(guid: string): Promise<void>;
  gotoFloor(floorId: string | number): Promise<void>;
  goHome(): Promise<void>;

  // Visibility & highlighting
  highlightObject(guid: string): Promise<void>;
  deHighlightObject(guid: string): Promise<void>;
  deHighlightAllObjects(): Promise<void>;
  hideObject(guid: string): Promise<void>;
  showObject(guid: string): Promise<void>;
  showAllObjects(): Promise<void>;
  highlightSystem(guid: string): Promise<void>;

  // Object & space info
  getObjectInfo(guid: string): Promise<Record<string, unknown>>;
  getFloors(): Promise<StreamBIMFloor[]>;
  getSpaces(): Promise<string[]>;
  valuesForObjectProperty(prop: string): Promise<string[]>;

  // Search & sets
  findObjects(query: { key: string; value: string; limit?: number }): Promise<string[]>;
  applyObjectSearch(query: ObjectSearchQuery, replace?: boolean): Promise<void>;
  getObjectInfoForSearch(query: ObjectSearchQuery): Promise<unknown>;
  resetObjectSearch(): Promise<void>;
  setSearchVisualizationMode(mode: SearchVisualizationMode): Promise<void>;
  zoomToSearchResult(): Promise<void>;
  quickSearch(freetext: string): Promise<unknown>;

  // Color coding (colors: hex strings without #)
  colorCodeObjects(map: Record<string, string>): Promise<void>;
  colorCodeObjectsWithLegends(opts: {
    data: Record<string, string>;
    legends: Record<string, string>;
  }): Promise<void>;
  colorCodeSpaces(map: Record<string, string>): Promise<void>;
  colorCodeSpacesWithLegends(opts: {
    data: Record<string, string>;
    legends?: Record<string, string>;
  }): Promise<void>;
  colorCodeByProperty(opts?: { pset?: string; propertyKey?: string }): Promise<void>;

  // Layers & grids
  getLayers(): Promise<Record<string, boolean>>;
  setLayers(layers: Record<string, boolean>): Promise<void>;
  showGrids(): Promise<void>;
  hideGrids(): Promise<void>;

  // Screenshots & maps
  takeScreenshot(): Promise<string>;
  getMapImage(opts: { width: number; height: number; resolution: number }): Promise<string>;
  getAnnotatedFloorplan(position: Vec3): Promise<unknown>;

  // Annotations
  createObject(opts: { center: Vec3; name: string }): Promise<string>;

  // Auth & UI (sensitive: setAuthToken — never log token)
  setAuthToken(token: string): Promise<void>;
  setStyles(css: string): Promise<void>;
  setSkyColor(color: string): Promise<void>;
  setNavigationMode(mode: 0 | 1): Promise<void>;
  setExpanded(bool: boolean): Promise<void>;
  setShowExpandButton(bool: boolean): Promise<void>;
  toggleShowAllFloors(bool: boolean): Promise<void>;

  /**
   * Authenticated REST from viewer context. Returns raw body (often JSON string).
   * Security: do not log responses; URLs may contain short-lived tokens.
   */
  makeApiRequest(opts: MakeApiRequestOptions): Promise<string>;
};

export type StreamBIMGlobal = {
  connectToParent(parentWindow: Window, methods?: StreamBIMWidgetCallbacks): Promise<void>;
  connectToChild?(iframe: HTMLIFrameElement, methods?: StreamBIMWidgetCallbacks): Promise<void>;
  connectToWindow?(
    targetWindow: Window,
    expectedUrl: string,
    methods?: StreamBIMWidgetCallbacks
  ): Promise<void>;
  API?: StreamBIMConnection;
};

declare global {
  interface Window {
    StreamBIM?: StreamBIMGlobal;
  }
}

export {};
