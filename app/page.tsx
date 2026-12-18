"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { TreeNode, HierarchyResult } from "@/lib/hierarchy-types";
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
  searchQuery: string;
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
  modelLayers: [], selectedGuid: null, searchQuery: "",
};

import {
  isSpatialLevelType,
  spatialLevelColor,
  NEUTRAL_DOT,
  NEUTRAL_LABEL,
} from "@/lib/ifc-type-meta";
import {
  buildTreeIndex,
  expandStateForPath,
  findSearchMatchIds,
  mergeIntoSet,
  nodeMatchesSearch,
} from "@/lib/tree-index";

function MvdCode({ mvd }: { mvd?: MvdInfo }) {
  const code = formatMvdCode(mvd);
  if (!code) return null;
  const tip = formatMvdTooltip(mvd);
  return (
    <>
      {" · "}
      <span className="text-slate-400" title={tip}>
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

  const update = useCallback((patch: Partial<AppState>) =>
    setState((s) => ({ ...s, ...patch })), []);

  const treeIndex = useMemo(
    () => (state.result ? buildTreeIndex(state.result.tree) : null),
    [state.result],
  );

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
      update({ selectedGuid: pick.guid });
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
      ...s, phase: "loading", result: null, errorMsg: null, selectedGuid: null,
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
      setState((s) => ({ ...s, phase: "done", result, progress: { message: "Done", percent: 100 } }));
    } catch (err) {
      setState((s) => ({
        ...s, phase: "error",
        errorMsg: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  const selectNode = useCallback((node: TreeNode) => {
    if (!node.guid) return;
    update({ selectedGuid: node.guid });
  }, [update]);

  const gotoNode = useCallback(async (node: TreeNode) => {
    if (!node.guid || !state.sbAPI) return;
    update({ selectedGuid: node.guid });
    try {
      await state.sbAPI.gotoObject(node.guid);
    } catch { /* ignore */ }
  }, [state.sbAPI, update]);

  useEffect(() => {
    if (!state.selectedGuid || !state.sbAPI) return;
    let cancelled = false;
    (async () => {
      try {
        await state.sbAPI!.deHighlightAllObjects();
        if (!cancelled) await state.sbAPI!.highlightObject(state.selectedGuid!);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [state.selectedGuid, state.sbAPI]);

  /* Search → expand all match paths + scroll to first hit */
  useEffect(() => {
    if (!state.result || !treeIndex) return;
    const q = state.searchQuery.trim().toLowerCase();
    if (!q) {
      setExpandedIds(new Set([state.result.tree.id]));
      return;
    }
    const matchIds = findSearchMatchIds(state.result.tree, q);
    if (!matchIds.length) return;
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
  }, [state.searchQuery, state.result, treeIndex]);

  const canLoad = !!(state.ifcFile || state.selectedLayer) && state.phase !== "loading";

  return (
    <div className="flex flex-col h-screen bg-navy-900 text-slate-200 text-sm">
      {/* Header */}
      <header className="shrink-0 bg-navy-800 border-b border-slate-700/60 px-4 py-3 flex items-center gap-3">
        <StreamBimLogo />
        <span className="text-slate-400 text-xs font-medium tracking-wide">IFC Structure</span>
        {state.result && (
          <div className="ml-auto text-right text-xs text-slate-500 leading-relaxed">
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
          <h2 className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest">{COPY.section}</h2>

          {state.sbConnecting && (
            <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
              <span className="inline-block w-3 h-3 rounded-full border-2 border-slate-600 border-t-brand animate-spin" />
              Connecting to StreamBIM…
            </div>
          )}
          {(state.sbAPI || state.sbConnecting) && (
            <select
              disabled={!state.sbAPI || state.modelLayers.length === 0}
              className="w-full bg-navy-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-40 disabled:cursor-not-allowed"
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
            <p className="text-xs text-slate-500">{COPY.dropHint}</p>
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
            <div className="flex justify-between text-xs text-slate-400">
              <span>{state.progress.message}</span>
              {state.progress.percent != null && <span>{state.progress.percent}%</span>}
            </div>
            <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
              <div className="h-full bg-brand rounded-full transition-all duration-500"
                style={{ width: `${state.progress.percent ?? 35}%` }} />
            </div>
          </div>
        )}

        {/* Error */}
        {state.phase === "error" && state.errorMsg && (
          <div className="rounded-lg border border-red-800/50 bg-red-950/30 px-3 py-2 text-xs text-red-300">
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
            className="w-full bg-navy-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-brand"
          />
        )}
      </div>

      {/* Tree */}
      {state.phase === "done" && state.result && (
        <div className="flex-1 overflow-y-auto scrollbar-thin px-2 pb-4">
          <TreeView
            node={state.result.tree}
            depth={0}
            selectedGuid={state.selectedGuid}
            searchQuery={state.searchQuery.toLowerCase().trim()}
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
      )}

      {/* Selected object bar */}
      {state.selectedGuid && (
        <div className="shrink-0 px-4 py-2 border-t border-slate-700/60 bg-navy-800 flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full bg-brand shrink-0" />
          <span className="text-slate-300 truncate font-mono">{state.selectedGuid}</span>
          {state.sbAPI && (
            <button
              onClick={async () => {
                try { await state.sbAPI!.gotoObject(state.selectedGuid!); } catch { /* ignore */ }
              }}
              className="ml-auto shrink-0 text-brand hover:underline"
            >
              Go →
            </button>
          )}
        </div>
      )}

      {/* Load button */}
      <div className="shrink-0 px-4 py-3 border-t border-slate-700/60 bg-navy-800">
        <button
          onClick={loadIfc}
          disabled={!canLoad}
          className={`w-full py-2.5 rounded-lg font-semibold text-sm transition-colors ${
            canLoad
              ? "bg-brand text-navy-900 hover:brightness-110"
              : "bg-slate-800 text-slate-600 cursor-not-allowed"
          }`}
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

function TreeView({ node, depth, selectedGuid, searchQuery, expandedIds, loadedPackedIds,
  scrollToNodeId, onToggleExpand, onLoadPacked, onScrolled, onSelect, onGoto, hasSB }: {
  node: TreeNode; depth: number; selectedGuid: string | null;
  searchQuery: string;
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
  const isSelectable = !!node.guid && !isSpatialLevelType(node.type);
  const isSelected = isSelectable && node.guid === selectedGuid;

  const visibleChildren = isPacked
    ? (isPackedLoaded ? (node.lazyChildren ?? []) : [])
    : node.children;
  const hasChildren = isPacked ? (node.count ?? 0) > 0 : node.children.length > 0;
  const isExpanded = expandedIds.has(node.id);

  const levelColor = spatialLevelColor(node.type);
  const textColor = levelColor ?? NEUTRAL_LABEL;
  const fillColor = levelColor ?? NEUTRAL_DOT;

  useEffect(() => {
    if (scrollToNodeId !== node.id || !rowRef.current) return;
    rowRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    onScrolled();
  }, [scrollToNodeId, node.id, onScrolled]);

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
          handleToggle();
          if (isSelectable) onSelect(node);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (isSelectable && hasSB) onGoto(node);
        }}
        className={`group flex items-center gap-1.5 px-2 py-1 rounded cursor-pointer select-none transition-colors ${
          isSelected
            ? "bg-brand/15 border border-brand/30"
            : isSelectable
            ? "hover:bg-slate-700/30"
            : hasChildren
            ? "hover:bg-slate-800/30"
            : ""
        }`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        <span className="w-3 shrink-0 flex items-center justify-center">
          {hasChildren ? (
            <svg className={`w-3 h-3 text-slate-500 transition-transform ${isExpanded ? "rotate-90" : ""}`}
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
          style={{ color: isSelected ? "#c5d100" : textColor }}
        >
          {displayName}
          {countLabel && <span className="text-slate-500 ml-1">{countLabel}</span>}
        </span>

        <span
          className="text-[10px] shrink-0 hidden group-hover:inline opacity-70"
          style={{ color: textColor }}
        >
          {node.type}
        </span>

        {isSelectable && hasSB && !isSelected && (
          <span className="text-[10px] text-slate-600 hidden group-hover:inline shrink-0">●</span>
        )}
      </div>

      {isExpanded && visibleChildren.length > 0 && (
        <div>
          {visibleChildren.map((child) => (
            <TreeView
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedGuid={selectedGuid}
              searchQuery={searchQuery}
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

function DropZone({ file, accept, label, onFile }: {
  file: File | null; accept: string; label: string; onFile: (f: File) => void;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
      className={`rounded-lg border-2 border-dashed px-4 py-3 cursor-pointer text-center transition-all ${
        drag ? "border-brand bg-brand/5" : file ? "border-slate-600 bg-navy-800" : "border-slate-700 bg-navy-800 hover:border-slate-500"
      }`}
    >
      <input ref={inputRef} type="file" accept={accept} className="hidden"
        onChange={(e) => { if (e.target.files?.[0]) onFile(e.target.files[0]); }} />
      {file ? (
        <div className="flex items-center justify-center gap-2">
          <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <span className="text-xs text-slate-300 font-medium truncate max-w-[200px]">{file.name}</span>
          <span className="text-xs text-slate-500 shrink-0">{(file.size / 1024).toFixed(0)} KB</span>
        </div>
      ) : (
        <p className="text-xs text-slate-500">{label}</p>
      )}
    </div>
  );
}

function StreamBimLogo() {
  return (
    <div className="flex items-center gap-1.5">
      <svg width="18" height="18" viewBox="0 0 28 28" fill="none">
        <polygon points="14,2 26,8 14,14 2,8" fill="#c5d100" />
        <polygon points="2,8 14,14 14,26 2,20" fill="#8a9200" />
        <polygon points="26,8 14,14 14,26 26,20" fill="#a8b800" />
      </svg>
      <span className="text-white font-bold text-sm leading-none" style={{ fontFamily: "'Barlow','Inter',sans-serif" }}>
        StreamBIM
      </span>
    </div>
  );
}
