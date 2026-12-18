import type { MvdInfo } from "./mvd";

export type TreeNode = {
  id: number;
  type: string;
  name: string;
  guid: string;
  count?: number;
  truncated?: boolean;
  /** Group with too many items — collapsed until expanded; leaves in lazyChildren. */
  packed?: boolean;
  /** Pre-built leaves for packed groups (loaded on first expand). */
  lazyChildren?: TreeNode[];
  children: TreeNode[];
};

export type PropertyRow = {
  name: string;
  value: string;
  unit?: string;
};

export type PropertyGroup = {
  name: string;
  rows: PropertyRow[];
};

export type HierarchyResult = {
  tree: TreeNode;
  schema: string;
  elementCount: number;
  viewDefinition?: string;
  mvd?: MvdInfo;
  setup?: Record<string, string>;
  /** Property sets + entity attributes keyed by STEP entity id. */
  propertiesById?: Record<number, PropertyGroup[]>;
};
