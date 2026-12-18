import type { PropertyGroup, TreeNode } from "./hierarchy-types";

export type PropertyFilter = {
  name: string;
  value: string;
  type: string;
};

export type TreeIndex = {
  rootId: number;
  byGuid: Map<string, TreeNode>;
  pathByGuid: Map<string, number[]>;
  pathById: Map<number, number[]>;
  nodeById: Map<number, TreeNode>;
};

function walkNode(
  node: TreeNode,
  ancestors: number[],
  index: Omit<TreeIndex, "rootId">,
): void {
  const path = [...ancestors, node.id];
  index.nodeById.set(node.id, node);
  index.pathById.set(node.id, path);
  if (node.guid) {
    index.byGuid.set(node.guid, node);
    index.pathByGuid.set(node.guid.toLowerCase(), path);
  }
  for (const child of node.children) walkNode(child, path, index);
  for (const child of node.lazyChildren ?? []) walkNode(child, path, index);
}

export function buildTreeIndex(root: TreeNode): TreeIndex {
  const index: Omit<TreeIndex, "rootId"> = {
    byGuid: new Map(),
    pathByGuid: new Map(),
    pathById: new Map(),
    nodeById: new Map(),
  };
  walkNode(root, [], index);
  return { rootId: root.id, ...index };
}

export function nodeMatchesQuery(node: TreeNode, query: string): boolean {
  const q = query.toLowerCase();
  if (node.name.toLowerCase().includes(q)) return true;
  if (node.type.toLowerCase().includes(q)) return true;
  if (node.guid && node.guid.toLowerCase().includes(q)) return true;
  return false;
}

export function nodeMatchesSearch(node: TreeNode, query: string): boolean {
  if (!query) return true;
  if (nodeMatchesQuery(node, query)) return true;
  const kids = [...node.children, ...(node.lazyChildren ?? [])];
  return kids.some((c) => nodeMatchesSearch(c, query));
}

/** All node ids whose name/type/guid matches the query. */
export function findSearchMatchIds(root: TreeNode, query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const ids: number[] = [];
  function walk(node: TreeNode): void {
    if (nodeMatchesQuery(node, q)) ids.push(node.id);
    for (const child of node.children) walk(child);
    for (const child of node.lazyChildren ?? []) walk(child);
  }
  walk(root);
  return ids;
}

/** Ancestor ids to expand + packed group ids to load so `targetId` is visible. */
export function expandStateForPath(
  path: number[],
  index: TreeIndex,
): { expandedIds: number[]; loadPackedIds: number[] } {
  const expandedIds: number[] = [];
  const loadPackedIds: number[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    expandedIds.push(path[i]);
    const n = index.nodeById.get(path[i]);
    if (n?.packed) loadPackedIds.push(n.id);
  }
  return { expandedIds, loadPackedIds };
}

export function mergeIntoSet(base: Set<number>, ids: number[]): Set<number> {
  if (!ids.length) return base;
  const next = new Set(base);
  for (const id of ids) next.add(id);
  return next;
}

export function nodeHasProperty(
  nodeId: number,
  propertiesById: Record<number, PropertyGroup[]> | undefined,
  name: string,
  value: string,
): boolean {
  const groups = propertiesById?.[nodeId];
  if (!groups) return false;
  const n = name.toLowerCase();
  const v = value.toLowerCase();
  return groups.some((g) =>
    g.rows.some((r) => r.name.toLowerCase() === n && r.value.toLowerCase() === v),
  );
}

/** Instance ids of `filter.type` that have the given property name+value. */
export function findPropertyMatchIds(
  root: TreeNode,
  propertiesById: Record<number, PropertyGroup[]> | undefined,
  filter: PropertyFilter,
): number[] {
  const ids: number[] = [];
  const type = filter.type.toLowerCase();
  function walk(node: TreeNode): void {
    if (node.type.toLowerCase() === type && nodeHasProperty(node.id, propertiesById, filter.name, filter.value)) {
      ids.push(node.id);
    }
    for (const child of node.children) walk(child);
    for (const child of node.lazyChildren ?? []) walk(child);
  }
  walk(root);
  return ids;
}

/** Match ids plus every ancestor so the tree can stay expanded to hits. */
export function visibleIdsForMatches(matchIds: number[], index: TreeIndex): Set<number> {
  const visible = new Set<number>([index.rootId]);
  for (const id of matchIds) {
    const path = index.pathById.get(id);
    if (!path) {
      visible.add(id);
      continue;
    }
    for (const pid of path) visible.add(pid);
  }
  return visible;
}
