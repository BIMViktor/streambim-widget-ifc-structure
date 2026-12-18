"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { TreeNode, HierarchyResult, PropertyGroup } from "@/lib/hierarchy-types";
import type { PropertyFilter } from "@/lib/tree-index";
import { detectIfcSchema, parseSpatialHierarchy } from "@/lib/ifc-spatial-parser";
import { formatMvdCode, formatMvdTooltip, MvdInfo } from "@/lib/mvd";
import {
  connectToStreamBIM, listIfcDocuments, downloadIfcFromStreamBIM,
  StreamBIMConnection, ModelLayer,
} from "@/lib/streambim";

/* ─── Types ─── */
type Phase = "idle" | "loading" | "done" | "error";

type AppState = {
  ifcFile: File | null;
  selectedLayer: ModelLayer | null;
  phase: Phase;
  progress: { message: string; percent: number | null };
  result: HierarchyResult | null;
  errorMsg: string | null;
  sbAPI: StreamBIMConnection | null;
  sbConnecting: boolean;
  sbFailed: boolean;
  isInFrame: boolean;
  modelLayers: ModelLayer[];
  selectedGuid: string | null;
  selectedNodeId: number | null;
  searchQuery: string;
  propertyFilter: PropertyFilter | null;
};

const COPY = {
  section: "IFC model",
  selectStreamBim: "— Select IFC model from StreamBIM —",
  noModels: "— No IFC models in project —",
  dropHint: "Or drop a local IFC model:",
  dropZone: "Drop IFC model here or click to browse",
  reading: "Reading IFC model…",
  downloading: "Downloading IFC model from StreamBIM…",
  parsing: (schema: string) => `Parsing ${schema} model…`,
  load: "Load IFC model",
  reload: "Reload model",
} as const;

const INITIAL: AppState = {
  ifcFile: null, selectedLayer: null,
  phase: "idle", progress: { message: "", percent: null },
  result: null, errorMsg: null,
  sbAPI: null, sbConnecting: false, sbFailed: false, isInFrame: false,
  modelLayers: [], selectedGuid: null, selectedNodeId: null, searchQuery: "", propertyFilter: null,
};

import {
  isSpatialLevelType,
  spatialLevelColor,
  NEUTRAL_DOT,
} from "@/lib/ifc-type-meta";
import {
  buildTreeIndex,
  expandStateForPath,
  findPropertyMatchIds,
  findSearchMatchIds,
  mergeIntoSet,
  nodeMatchesSearch,
  visibleIdsForMatches,
} from "@/lib/tree-index";

function MvdCode({ mvd }: { mvd?: MvdInfo }) {
  const code = formatMvdCode(mvd);
  if (!code) return null;
  const tip = formatMvdTooltip(mvd);
  return (
    <>
      {" · "}
      <span className="widget-muted" title={tip}>
        {code}
      </span>
    </>
  );
}

/* ─── Page ─── */
export default function IFCStructure() {
  const [state, setState] = useState<AppState>(INITIAL);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [loadedPackedIds, setLoadedPackedIds] = useState<Set<number>>(new Set());
  const [scrollToNodeId, setScrollToNodeId] = useState<number | null>(null);
  const [panelHeight, setPanelHeight] = useState(260);
  const splitRef = useRef<HTMLDivElement>(null);

  const update = useCallback((patch: Partial<AppState>) =>
    setState((s) => ({ ...s, ...patch })), []);

  const treeIndex = useMemo(
    () => (state.result ? buildTreeIndex(state.result.tree) : null),
    [state.result],
  );
  const treeIndexRef = useRef(treeIndex);
  treeIndexRef.current = treeIndex;

  const propertyMatchIds = useMemo(() => {
    if (!state.result || !state.propertyFilter) return [] as number[];
    return findPropertyMatchIds(state.result.tree, state.result.propertiesById, state.propertyFilter);
  }, [state.result, state.propertyFilter]);

  const visibleIds = useMemo(() => {
    if (!treeIndex || !state.propertyFilter) return null;
    return visibleIdsForMatches(propertyMatchIds, treeIndex);
  }, [treeIndex, state.propertyFilter, propertyMatchIds]);

  const toggleExpand = useCallback((nodeId: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }, []);

  const loadPackedGroup = useCallback((nodeId: number) => {
    setLoadedPackedIds((prev) => mergeIntoSet(prev, [nodeId]));
  }, []);

  /* ── Select object in tree + highlight in StreamBIM ── */

  /* Auto-connect to StreamBIM when in iframe */
  useEffect(() => {
    update({ isInFrame: window.self !== window.top });
    if (!state.isInFrame || state.sbAPI || state.sbConnecting || state.sbFailed) return;
    update({ sbConnecting: true });
    connectToStreamBIM((pick) => {
      const node = treeIndexRef.current?.byGuid.get(pick.guid);
      update({ selectedGuid: pick.guid, selectedNodeId: node?.id ?? null });
    }).then(async (api) => {
      if (!api) { update({ sbConnecting: false, sbFailed: true }); return; }
      const layers = await listIfcDocuments(api);
      update({ sbAPI: api, sbConnecting: false, modelLayers: layers });
    }).catch(() => update({ sbConnecting: false, sbFailed: true }));
  }, [state.isInFrame, state.sbAPI, state.sbConnecting, state.sbFailed, update]);

  /* ── Load IFC ── */
  async function loadIfc() {
    const { ifcFile, selectedLayer, sbAPI } = state;
    if (!ifcFile && !selectedLayer) return;

    setState((s) => ({
      ...s, phase: "loading", result: null, errorMsg: null, selectedGuid: null, selectedNodeId: null,
      propertyFilter: null,
      progress: { message: COPY.reading, percent: 10 },
    }));
    setExpandedIds(new Set());
    setLoadedPackedIds(new Set());
    setScrollToNodeId(null);

    try {
      let buffer: ArrayBuffer;
      if (selectedLayer && sbAPI) {
        setState((s) => ({ ...s, progress: { message: COPY.downloading, percent: null } }));
        buffer = await downloadIfcFromStreamBIM(sbAPI, selectedLayer);
      } else {
        buffer = await ifcFile!.arrayBuffer();
      }

      const schema = detectIfcSchema(buffer);
      setState((s) => ({
        ...s,
        progress: {
          message: COPY.parsing(schema),
          percent: 50,
        },
      }));

      const result = parseSpatialHierarchy(buffer);
      setExpandedIds(new Set([result.tree.id]));
      setLoadedPackedIds(new Set());
      setScrollToNodeId(null);
      setState((s) => ({
        ...s,
        phase: "done",
        result,
        selectedNodeId: result.tree.id,
        selectedGuid: result.tree.guid || null,
        progress: { message: "Done", percent: 100 },
      }));
    } catch (err) {
      setState((s) => ({
        ...s, phase: "error",
        errorMsg: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  const selectNode = useCallback((node: TreeNode) => {
    update({ selectedGuid: node.guid || null, selectedNodeId: node.id });
  }, [update]);

  const gotoNode = useCallback(async (node: TreeNode) => {
    if (!node.guid || !state.sbAPI) return;
    update({ selectedGuid: node.guid, selectedNodeId: node.id });
    try {
      await state.sbAPI.gotoObject(node.guid);
    } catch { /* ignore */ }
  }, [state.sbAPI, update]);

  useEffect(() => {
    if (state.propertyFilter) return;
    if (!state.selectedGuid || !state.sbAPI) return;
    let cancelled = false;
    (async () => {
      try {
        await state.sbAPI!.deHighlightAllObjects();
        if (!cancelled) await state.sbAPI!.highlightObject(state.selectedGuid!);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [state.selectedGuid, state.sbAPI, state.propertyFilter]);

  useEffect(() => {
    if (!state.propertyFilter || !state.sbAPI || !treeIndex) return;
    const api = state.sbAPI;
    const filter = state.propertyFilter;
    const guids = propertyMatchIds
      .map((id) => treeIndex.nodeById.get(id)?.guid)
      .filter((g): g is string => !!g);
    let cancelled = false;
    (async () => {
      try {
        await api.resetObjectSearch().catch(() => {});
        await api.setSearchVisualizationMode("FADED").catch(() => {});
        try {
          const buildingId = await api.getBuildingId();
          await api.applyObjectSearch({
            filter: {
              rules: [[
                { buildingId, propKey: "IFC type", propValue: filter.type, operator: "=" },
                { buildingId, propKey: filter.name, propValue: filter.value, operator: "=" },
              ]],
            },
          }, true);
        } catch {
          await api.deHighlightAllObjects().catch(() => {});
          for (const guid of guids.slice(0, 60)) {
            if (cancelled) break;
            await api.highlightObject(guid).catch(() => {});
          }
        }
      } catch { /* ignore */ }
    })();
    return () => {
      cancelled = true;
      api.resetObjectSearch().catch(() => {});
    };
  }, [state.propertyFilter, propertyMatchIds, state.sbAPI, treeIndex]);

  const applyPropertyFilter = useCallback((name: string, value: string, type: string) => {
    const next: PropertyFilter = { name, value, type };
    setState((s) => {
      const same = s.propertyFilter
        && s.propertyFilter.name.toLowerCase() === name.toLowerCase()
        && s.propertyFilter.value.toLowerCase() === value.toLowerCase()
        && s.propertyFilter.type.toLowerCase() === type.toLowerCase();
      return { ...s, propertyFilter: same ? null : next };
    });
  }, []);

  const onResizePointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = panelHeight;
    const maxH = Math.max(180, (splitRef.current?.clientHeight ?? 600) * 0.85);
    const move = (ev: PointerEvent) => {
      const next = Math.round(startH + (startY - ev.clientY));
      setPanelHeight(Math.min(maxH, Math.max(120, next)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }, [panelHeight]);

  /* Search / property filter → expand match paths + scroll to first hit */
  useEffect(() => {
    if (!state.result || !treeIndex) return;
    const q = state.searchQuery.trim().toLowerCase();
    const matchIds = state.propertyFilter
      ? propertyMatchIds
      : q
        ? findSearchMatchIds(state.result.tree, q)
        : [];
    if (!matchIds.length) {
      if (!q && !state.propertyFilter) setExpandedIds(new Set([state.result.tree.id]));
      return;
    }
    let exp = new Set<number>([treeIndex.rootId]);
    let load = new Set<number>();
    for (const id of matchIds) {
      const path = treeIndex.pathById.get(id);
      if (!path) continue;
      const st = expandStateForPath(path, treeIndex);
      exp = mergeIntoSet(exp, st.expandedIds);
      load = mergeIntoSet(load, st.loadPackedIds);
    }
    setExpandedIds(exp);
    setLoadedPackedIds(load);
    setScrollToNodeId(matchIds[0]);
  }, [state.searchQuery, state.propertyFilter, propertyMatchIds, state.result, treeIndex]);

  const canLoad = !!(state.ifcFile || state.selectedLayer) && state.phase !== "loading";

  return (
    <div className="widget flex flex-col text-sm">
      {/* Header */}
      <header className="widget-bar shrink-0 border-b px-4 py-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <StreamBimLogo />
        <h1 className="text-base font-semibold tracking-tight">IFC Structure</h1>
        <span className="text-[9px] widget-muted font-mono">v1.2</span>
        {state.result && (
          <div className="ml-auto text-right text-xs widget-muted leading-relaxed">
            <div>
              {state.result.schema}
              <MvdCode mvd={state.result.mvd} />
              {" · "}
              {state.result.elementCount.toLocaleString()} elements
            </div>
          </div>
        )}
      </header>

      {/* Source picker */}
      <div className="shrink-0 px-4 pt-4 pb-2 space-y-3">
        <div className="space-y-1.5">
          <h2 className="text-xs font-semibold widget-muted">{COPY.section}</h2>

          {state.sbConnecting && (
            <div className="flex items-center gap-2 text-xs widget-muted py-1">
              <span className="inline-block w-3 h-3 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)] animate-spin" />
              Connecting to StreamBIM…
            </div>
          )}
          {(state.sbAPI || state.sbConnecting) && (
            <select
              disabled={!state.sbAPI || state.modelLayers.length === 0}
              className="widget-field px-3 py-2 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              value={state.selectedLayer?.id ?? ""}
              onChange={(e) => {
                const layer = state.modelLayers.find((l) => l.id === e.target.value) ?? null;
                update({ selectedLayer: layer, ifcFile: null, result: null });
              }}
            >
              {state.sbConnecting
                ? <option>— Connecting… —</option>
                : state.modelLayers.length === 0
                  ? <option value="">{COPY.noModels}</option>
                  : <>
                      <option value="">{COPY.selectStreamBim}</option>
                      {state.modelLayers.map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </>
              }
            </select>
          )}

          {(state.sbAPI || state.sbConnecting) && (
            <p className="text-xs widget-muted">{COPY.dropHint}</p>
          )}

          <DropZone
            file={state.ifcFile} accept=".ifc"
            label={COPY.dropZone}
            onFile={(f) => update({ ifcFile: f, selectedLayer: null, result: null })}
          />
        </div>

        {/* Progress */}
        {state.phase === "loading" && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs widget-muted">
              <span>{state.progress.message}</span>
              {state.progress.percent != null && <span>{state.progress.percent}%</span>}
            </div>
            <div className="h-1.5 widget-track rounded-full overflow-hidden">
              <div className="h-full widget-accent rounded-full transition-all duration-500"
                style={{ width: `${state.progress.percent ?? 35}%` }} />
            </div>
          </div>
        )}

        {/* Error */}
        {state.phase === "error" && state.errorMsg && (
          <div className="widget-error px-3 py-2 text-xs">
            <span className="font-semibold block mb-0.5">Failed to load</span>
            {state.errorMsg}
          </div>
        )}

        {/* Search (only when tree loaded) */}
        {state.phase === "done" && state.result && (
          <input
            type="text"
            placeholder="Search by name, type or GUID…"
            value={state.searchQuery}
            onChange={(e) => update({ searchQuery: e.target.value })}
            className="widget-field px-3 py-2 text-sm"
          />
        )}
      </div>

      {/* Tree + properties */}
      {state.phase === "done" && state.result && (
        <div ref={splitRef} className="flex-1 min-h-0 flex flex-col">
          {state.propertyFilter && (
            <div className="shrink-0 flex items-center gap-2 px-3 pb-1.5">
              <span className="text-[10px] widget-filter rounded-full px-2 py-0.5 truncate">
                {state.propertyFilter.type} · {state.propertyFilter.name} = {state.propertyFilter.value}
              </span>
              <span className="text-[10px] widget-muted shrink-0">
                {propertyMatchIds.length} match{propertyMatchIds.length === 1 ? "" : "es"}
              </span>
              <button
                type="button"
                onClick={() => update({ propertyFilter: null })}
                className="text-[10px] widget-muted hover:underline underline shrink-0"
              >
                Clear
              </button>
            </div>
          )}
          <div className="widget-tree mx-4 mb-3 flex-1 min-h-0 overflow-auto p-1">
            <TreeView
              node={state.result.tree}
              depth={0}
              selectedId={state.selectedNodeId}
              searchQuery={state.searchQuery.toLowerCase().trim()}
              visibleIds={visibleIds}
              expandedIds={expandedIds}
              loadedPackedIds={loadedPackedIds}
              scrollToNodeId={scrollToNodeId}
              onToggleExpand={toggleExpand}
              onLoadPacked={loadPackedGroup}
              onScrolled={() => setScrollToNodeId(null)}
              onSelect={selectNode}
              onGoto={gotoNode}
              hasSB={!!state.sbAPI}
            />
          </div>
          <PropertiesPanel
            node={state.selectedNodeId != null ? treeIndex?.nodeById.get(state.selectedNodeId) ?? null : null}
            groups={
              state.selectedNodeId != null
                ? state.result.propertiesById?.[state.selectedNodeId] ?? []
                : []
            }
            guid={state.selectedGuid}
            hasSB={!!state.sbAPI}
            height={panelHeight}
            onResizePointerDown={onResizePointerDown}
            propertyFilter={state.propertyFilter}
            onPropertyClick={applyPropertyFilter}
            onGoto={async () => {
              if (!state.selectedGuid || !state.sbAPI) return;
              try { await state.sbAPI.gotoObject(state.selectedGuid); } catch { /* ignore */ }
            }}
          />
        </div>
      )}

      {/* Load button */}
      <div className="widget-bar mt-auto shrink-0 px-4 py-3 border-t">
        <button
          onClick={loadIfc}
          disabled={!canLoad}
          className="widget-primary py-2.5 font-semibold text-sm transition-colors"
        >
          {state.phase === "loading"
            ? state.progress.message || "Loading…"
            : state.phase === "done"
            ? COPY.reload
            : COPY.load}
        </button>
      </div>
    </div>
  );
}

/* ─── Tree view ─── */

function TreeView({ node, depth, selectedId, searchQuery, visibleIds, expandedIds, loadedPackedIds,
  scrollToNodeId, onToggleExpand, onLoadPacked, onScrolled, onSelect, onGoto, hasSB }: {
  node: TreeNode; depth: number; selectedId: number | null;
  searchQuery: string;
  visibleIds: Set<number> | null;
  expandedIds: Set<number>;
  loadedPackedIds: Set<number>;
  scrollToNodeId: number | null;
  onToggleExpand: (id: number) => void;
  onLoadPacked: (id: number) => void;
  onScrolled: () => void;
  onSelect: (n: TreeNode) => void;
  onGoto: (n: TreeNode) => void;
  hasSB: boolean;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const isGroup = node.count != null;
  const isPacked = !!node.packed;
  const isPackedLoaded = !isPacked || loadedPackedIds.has(node.id);
  const isHighlightable = !!node.guid && !isSpatialLevelType(node.type);
  const isSelected = node.id === selectedId;

  const visibleChildren = isPacked
    ? (isPackedLoaded ? (node.lazyChildren ?? []) : [])
    : node.children;
  const hasChildren = isPacked ? (node.count ?? 0) > 0 : node.children.length > 0;
  const isExpanded = expandedIds.has(node.id);

  const fillColor = spatialLevelColor(node.type) ?? NEUTRAL_DOT;

  useEffect(() => {
    if (scrollToNodeId !== node.id || !rowRef.current) return;
    rowRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    onScrolled();
  }, [scrollToNodeId, node.id, onScrolled]);

  if (visibleIds && !visibleIds.has(node.id)) return null;
  if (searchQuery && !nodeMatchesSearch(node, searchQuery)) return null;

  const displayName = node.name || node.type;
  const countLabel = isGroup && node.count != null
    ? isPacked && !isPackedLoaded
      ? ` (${node.count})`
      : node.truncated
        ? ` (${node.count}, showing first 150)`
        : ` (${node.count})`
    : "";

  const handleToggle = () => {
    if (!hasChildren) return;
    if (isPacked && !isPackedLoaded) onLoadPacked(node.id);
    onToggleExpand(node.id);
  };

  return (
    <div>
      <div
        ref={rowRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (hasChildren) handleToggle();
          if (isHighlightable && hasSB) onGoto(node);
        }}
        className="widget-tree-row group flex items-center gap-1.5 px-2 py-1 rounded-md cursor-pointer select-none transition-colors"
        data-interactive="true"
        data-selected={isSelected}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        <span
          className="w-3 shrink-0 flex items-center justify-center"
          onClick={(e) => {
            e.stopPropagation();
            handleToggle();
          }}
        >
          {hasChildren ? (
            <svg className={`w-3 h-3 widget-muted transition-transform ${isExpanded ? "rotate-90" : ""}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          ) : null}
        </span>

        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: fillColor }}
        />

        <span
          className={`flex-1 truncate text-xs leading-5 ${isSelected ? "font-medium" : ""}`}
        >
          {displayName}
          {countLabel && <span className="widget-muted ml-1">{countLabel}</span>}
        </span>

        <span
          className="widget-muted text-[10px] shrink-0 hidden group-hover:inline"
        >
          {node.type}
        </span>

        {isHighlightable && hasSB && !isSelected && (
          <span className="text-[10px] widget-muted hidden group-hover:inline shrink-0">●</span>
        )}
      </div>

      {isExpanded && visibleChildren.length > 0 && (
        <div>
          {visibleChildren.map((child) => (
            <TreeView
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              searchQuery={searchQuery}
              visibleIds={visibleIds}
              expandedIds={expandedIds}
              loadedPackedIds={loadedPackedIds}
              scrollToNodeId={scrollToNodeId}
              onToggleExpand={onToggleExpand}
              onLoadPacked={onLoadPacked}
              onScrolled={onScrolled}
              onSelect={onSelect}
              onGoto={onGoto}
              hasSB={hasSB}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Sub-components ─── */

/* ─── Properties panel ─── */

function PropertiesPanel({
  node,
  groups,
  guid,
  hasSB,
  height,
  onResizePointerDown,
  propertyFilter,
  onPropertyClick,
  onGoto,
}: {
  node: TreeNode | null | undefined;
  groups: PropertyGroup[];
  guid: string | null;
  hasSB: boolean;
  height: number;
  onResizePointerDown: (e: React.PointerEvent) => void;
  propertyFilter: PropertyFilter | null;
  onPropertyClick: (name: string, value: string, type: string) => void;
  onGoto: () => void;
}) {
  if (!node) {
    return (
      <div className="widget-bar shrink-0 border-t">
        <div
          onPointerDown={onResizePointerDown}
          className="h-1.5 cursor-row-resize widget-resize"
          title="Drag to resize"
        />
        <div className="px-3 py-3 text-[11px] widget-muted">
          Select an object in the tree to view properties.
        </div>
      </div>
    );
  }

  const title = node.name || node.type;
  const isTypeGroup = node.count != null && !node.guid;

  return (
    <div
      className="widget-bar shrink-0 border-t flex flex-col"
      style={{ height }}
    >
      <div
        onPointerDown={onResizePointerDown}
        className="h-1.5 shrink-0 cursor-row-resize widget-resize flex items-center justify-center"
        title="Drag to resize height"
      >
        <span className="w-8 h-0.5 rounded-full bg-[var(--text-muted)]" />
      </div>
      <div className="shrink-0 px-3 py-2 border-b border-[var(--border)] flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold truncate">{title}</div>
          <div className="text-[10px] widget-muted truncate">
            {node.type}
            {node.count != null ? ` · ${node.count}` : ""}
            <span className="widget-muted"> · click a value to filter this type</span>
          </div>
        </div>
        {guid && hasSB && (
          <button onClick={onGoto} className="shrink-0 text-[10px] font-semibold underline underline-offset-2">
            Go →
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto widget-scroll">
        {groups.length === 0 ? (
          <p className="px-3 py-3 text-[11px] widget-muted">
            {isTypeGroup
              ? "Select an object in this group to view properties."
              : "No properties found for this object."}
          </p>
        ) : (
          groups.map((group) => (
            <details key={group.name} open className="border-b border-[var(--border)]">
              <summary className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider widget-muted cursor-pointer hover:underline select-none">
                {group.name}
              </summary>
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-[9px] uppercase tracking-wider widget-muted">
                    <th className="text-left font-medium px-3 py-1 w-[38%]">Name</th>
                    <th className="text-left font-medium px-3 py-1">Value</th>
                    {group.rows.some((r) => r.unit) && (
                      <th className="text-left font-medium px-3 py-1 w-14">Unit</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row, i) => {
                    const active = !!(
                      propertyFilter
                      && propertyFilter.name.toLowerCase() === row.name.toLowerCase()
                      && propertyFilter.value.toLowerCase() === row.value.toLowerCase()
                      && propertyFilter.type.toLowerCase() === node.type.toLowerCase()
                    );
                    return (
                      <tr
                        key={`${row.name}-${i}`}
                        className="widget-property-row cursor-pointer"
                        data-selected={active}
                        title="Click to filter this IFC type by this property"
                        onClick={(e) => {
                          if (e.ctrlKey || e.metaKey) {
                            void navigator.clipboard?.writeText(row.value).catch(() => {});
                            return;
                          }
                          onPropertyClick(row.name, row.value, node.type);
                        }}
                      >
                        <td className="px-3 py-1 align-top widget-muted whitespace-nowrap">{row.name}</td>
                        <td className={`px-3 py-1 align-top break-all ${active ? "font-semibold" : ""}`}>
                          {row.value || "—"}
                        </td>
                        {group.rows.some((r) => r.unit) && (
                          <td className="px-3 py-1 align-top widget-muted">{row.unit ?? ""}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </details>
          ))
        )}
      </div>
    </div>
  );
}

function DropZone({ file, accept, label, onFile }: {
  file: File | null; accept: string; label: string; onFile: (f: File) => void;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input ref={inputRef} type="file" accept={accept} className="hidden"
        onChange={(e) => { if (e.target.files?.[0]) onFile(e.target.files[0]); }} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const droppedFile = e.dataTransfer.files[0];
          if (droppedFile) onFile(droppedFile);
        }}
        className="widget-dropzone px-4 py-3 cursor-pointer text-center transition-colors"
        data-dragging={drag}
      >
        {file ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="w-3.5 h-3.5 shrink-0 widget-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <span className="text-xs font-medium truncate">{file.name}</span>
            <span className="text-xs widget-muted shrink-0">{(file.size / 1024).toFixed(0)} KB</span>
          </span>
        ) : (
          <span className="text-xs widget-muted">{label}</span>
        )}
      </button>
    </div>
  );
}

function StreamBimLogo() {
  return (
    <div className="flex items-center gap-1.5">
      <svg width="18" height="18" viewBox="0 0 28 28" fill="none">
        <polygon points="14,2 26,8 14,14 2,8" fill="var(--accent)" />
        <polygon points="2,8 14,14 14,26 2,20" fill="#8a9200" />
        <polygon points="26,8 14,14 14,26 26,20" fill="#a8b800" />
      </svg>
      <span className="font-semibold text-sm leading-none">
        StreamBIM
      </span>
    </div>
  );
}
