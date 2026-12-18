/**
 * IFC Structure WASM Worker — same protocol as ids-widget
 */

const MessageType = {
  INIT: "init", API_CALL: "api_call", READY: "ready",
  API_RESPONSE: "api_response", ERROR: "error", PROGRESS: "progress", DISPOSED: "disposed"
};

let API = null, pyodide = null, ready = false, CONFIG = null;

async function loadConfig() {
  if (CONFIG) return CONFIG;
  try {
    const r = await fetch("/config.json");
    CONFIG = (await r.json()).wasm;
  } catch {
    CONFIG = {
      pyodide_url: "https://cdn.jsdelivr.net/pyodide/v0.27.0/full/",
      wheel_url: "https://cdn.jsdelivr.net/gh/IfcOpenShell/wasm-wheels@main/ifcopenshell-0.8.2+d50e806-cp312-cp312-emscripten_3_1_58_wasm32.whl",
      cache_version: "v3"
    };
  }
  return CONFIG;
}

function sendProgress(message, percent = null) {
  self.postMessage({ type: MessageType.PROGRESS, payload: { message, percent } });
}

async function initEnvironment() {
  if (ready) return;
  await loadConfig();

  sendProgress("Loading Pyodide runtime…", 10);
  importScripts(`${CONFIG.pyodide_url}pyodide.js`);
  pyodide = await loadPyodide({ indexURL: CONFIG.pyodide_url });

  sendProgress("Loading micropip…", 30);
  await pyodide.loadPackage("micropip");
  sendProgress("Loading numpy…", 40);
  await pyodide.loadPackage("numpy");

  const micropip = pyodide.pyimport("micropip");
  sendProgress("Installing IfcOpenShell (~30s first run)…", 50);
  try {
    await micropip.install(CONFIG.wheel_url);
    console.log("[worker] ifcopenshell installed");
  } catch (e) {
    throw new Error(`Failed to install IfcOpenShell: ${e.message}`);
  }

  sendProgress("Initializing hierarchy engine…", 90);
  API = await initAPI(pyodide);
  sendProgress("Ready!", 100);
  ready = true;
}

async function initAPI(pyodide) {
  await pyodide.runPythonAsync(`import ifcopenshell, json`);

  return {
    async extractHierarchy(ifcData) {
      const path = `/tmp/hierarchy_${Date.now()}.ifc`;
      pyodide.FS.writeFile(path, new Uint8Array(ifcData));

      sendProgress("Opening IFC file…", 60);

      const result = await pyodide.runPythonAsync(`
import ifcopenshell, json, re

MAX_GROUP_ITEMS = 150

SPATIAL_TYPES = {
    'IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace',
    'IfcBridge', 'IfcBridgePart', 'IfcRoad', 'IfcRoadPart',
    'IfcRailway', 'IfcRailwayPart', 'IfcFacility', 'IfcFacilityPart',
    'IfcExternalSpatialElement', 'IfcAlignment',
}

LONG_NAME_TYPES = {'IfcSpace', 'IfcZone', 'IfcExternalSpatialElement'}

def _prop_value(prop):
    v = getattr(prop, 'NominalValue', None)
    if v is None:
        return ''
    if hasattr(v, 'wrappedValue'):
        return str(v.wrappedValue)
    return str(v)

def _file_meta(ifc):
    meta = {'viewDefinition': ''}
    try:
        desc = ifc.wrapped_data.header.file_description.description
        if desc:
            items = list(desc) if isinstance(desc, (list, tuple)) else [str(desc)]
            view_items = [str(d) for d in items if 'viewdefinition' in str(d).lower()]
            meta['viewDefinition'] = view_items[0] if view_items else (str(items[0]) if items else '')
    except Exception:
        pass
    return meta

def _project_setup(project):
    setup = {}
    for rel in getattr(project, 'IsDefinedBy', []):
        if not rel.is_a('IfcRelDefinesByProperties'):
            continue
        pdef = rel.RelatingPropertyDefinition
        if not pdef.is_a('IfcPropertySet'):
            continue
        name = str(getattr(pdef, 'Name', '') or '')
        if name not in ('SETRV_Metadata', 'SE-TRV_Metadata', 'Pset_ModelSetup', 'ModelSetup') and 'metadata' not in name.lower():
            continue
        for prop in getattr(pdef, 'HasProperties', []) or []:
            pname = str(getattr(prop, 'Name', '') or '').strip()
            if pname:
                setup[pname] = _prop_value(prop)
    return setup

def _display_name(el):
    name = str(getattr(el, 'Name', '') or '')
    if el.is_a() in LONG_NAME_TYPES:
        long_name = str(getattr(el, 'LongName', '') or '')
        if name and long_name:
            return f"{name} \\u2013 {long_name}"
        return name or long_name or ''
    return name

def _leaf(obj):
    return {
        'id': obj.id(),
        'type': obj.is_a(),
        'name': _display_name(obj),
        'guid': str(getattr(obj, 'GlobalId', '') or ''),
        'children': []
    }

def _node(el, visited, include_elements):
    eid = el.id()
    if eid in visited:
        return {
            'id': eid, 'type': el.is_a(), 'name': _display_name(el),
            'guid': str(getattr(el, 'GlobalId', '') or ''), 'children': []
        }
    visited.add(eid)

    node = {
        'id': eid,
        'type': el.is_a(),
        'name': _display_name(el),
        'guid': str(getattr(el, 'GlobalId', '') or ''),
        'children': []
    }

    by_type = {}

    def add_to_group(obj):
        t = obj.is_a()
        if t not in by_type:
            by_type[t] = []
        by_type[t].append(_leaf(obj))

    for rel in getattr(el, 'IsDecomposedBy', []):
        for child in rel.RelatedObjects:
            if child.is_a() in SPATIAL_TYPES:
                child_node = _node(child, visited, include_elements)
                if child_node:
                    node['children'].append(child_node)
            elif include_elements:
                add_to_group(child)

    if include_elements and hasattr(el, 'ContainsElements'):
        for rel in el.ContainsElements:
            for obj in rel.RelatedElements:
                add_to_group(obj)

    for type_name in sorted(by_type.keys()):
        items = by_type[type_name]
        total = len(items)
        group = {
            'id': -(hash(type_name + str(eid)) % 2**31),
            'type': 'group',
            'name': type_name,
            'guid': '',
            'count': total,
            'children': items[:MAX_GROUP_ITEMS] if include_elements else []
        }
        if include_elements and total > MAX_GROUP_ITEMS:
            group['truncated'] = True
        node['children'].append(group)

    return node

ifc = ifcopenshell.open("${path}")
schema = ifc.schema
include_elements = 'IFC4X3' not in schema.upper()
file_meta = _file_meta(ifc)
projects = ifc.by_type('IfcProject')
project = projects[0] if projects else None
root = _node(project, set(), include_elements) if project else {
    'id': -1, 'type': 'IfcProject', 'name': '(empty)', 'guid': '', 'children': []
}
setup = _project_setup(project) if project else {}
element_count = sum(1 for _ in ifc.by_type('IfcProduct'))

json.dumps({
    'tree': root,
    'schema': schema,
    'elementCount': element_count,
    'viewDefinition': file_meta.get('viewDefinition', ''),
    'setup': setup,
})
      `);

      sendProgress("Building tree…", 90);
      try { pyodide.FS.unlink(path); } catch {}

      return JSON.parse(result);
    }
  };
}

async function handleApiCall({ method, args = [] }) {
  if (API && typeof API[method] === "function") return await API[method](...args);
  throw new Error(`Unknown API method: ${method}`);
}

self.addEventListener("message", async (event) => {
  const { type, payload, id } = event.data;
  try {
    if (type === MessageType.INIT) {
      await initEnvironment();
      self.postMessage({ type: MessageType.READY, payload: { success: true }, id });
    } else if (type === MessageType.API_CALL) {
      if (!ready) throw new Error("Pyodide not initialized");
      const result = await handleApiCall(payload);
      self.postMessage({ type: MessageType.API_RESPONSE, payload: result, id });
    } else {
      throw new Error(`Unknown message type: ${type}`);
    }
  } catch (error) {
    self.postMessage({
      type: MessageType.ERROR,
      payload: { message: error.message, stack: error.stack },
      id
    });
  }
});
