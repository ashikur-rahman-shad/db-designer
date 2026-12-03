import type { DesignSummary, Folder } from "./types";

export interface FolderNode {
  folder: Folder;
  folders: FolderNode[];
  designs: DesignSummary[];
}

export interface FolderTree {
  folders: FolderNode[];
  designs: DesignSummary[];
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/**
 * Builds the home-page tree from the folders and the design placements (designId → folderId). Folders sort by name; designs keep the order they came in (most recently updated first).
 * A folder whose parent is missing, or whose ancestry loops, is shown at the top level so nothing ever disappears.
 */
export function buildFolderTree(folders: Folder[], designs: DesignSummary[], placements: Record<string, string> = {}): FolderTree {
  const nodes = new Map(folders.map((f) => [f.id, { folder: f, folders: [], designs: [] } as FolderNode]));
  const parents = new Map(folders.map((f) => [f.id, f.parentId]));
  const root: FolderTree = { folders: [], designs: [] };
  for (const node of nodes.values()) {
    const p = node.folder.parentId;
    const parent = p && reachesTop(parents, node.folder.id) ? nodes.get(p) : undefined;
    (parent ? parent.folders : root.folders).push(node);
  }
  for (const d of designs) (nodes.get(placements[d.id])?.designs ?? root.designs).push(d);
  const sort = (list: FolderNode[]) => { list.sort((a, b) => byName(a.folder, b.folder)); list.forEach((n) => sort(n.folders)); };
  sort(root.folders);
  return root;
}

/** True when walking up from `id` reaches the top level (no loop). */
function reachesTop(parent: Map<string, string | null>, id: string): boolean {
  const seen = new Set<string>();
  for (let cur: string | null | undefined = id; cur; cur = parent.get(cur)) {
    if (seen.has(cur)) return false;
    seen.add(cur);
  }
  return true;
}

/** True when `folderId` is `ancestorId` or lies somewhere inside it (moving `ancestorId` there would make a loop). */
export function isWithin(folders: Folder[], folderId: string | null, ancestorId: string): boolean {
  const parent = new Map(folders.map((f) => [f.id, f.parentId]));
  const seen = new Set<string>();
  for (let cur = folderId; cur && !seen.has(cur); cur = parent.get(cur) ?? null) {
    if (cur === ancestorId) return true;
    seen.add(cur);
  }
  return false;
}

/** "Parent / Child / Folder" path of a folder, for menus. */
export function folderPath(folders: Folder[], id: string): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  const seen = new Set<string>();
  for (let f = byId.get(id); f && !seen.has(f.id); f = f.parentId ? byId.get(f.parentId) : undefined) {
    seen.add(f.id);
    parts.unshift(f.name);
  }
  return parts.join(" / ");
}

/** Number of designs in a folder and all its sub-folders. */
export function countDesigns(node: FolderNode): number {
  return node.designs.length + node.folders.reduce((n, c) => n + countDesigns(c), 0);
}

/**
 * Keeps designs whose name or short description contains `query` (case-insensitive), the folders leading to them,
 * and folders whose own name or description matches (with everything in them). An empty query returns the tree unchanged.
 */
export function filterFolderTree(tree: FolderTree, query: string): FolderTree {
  const q = query.trim().toLowerCase();
  if (!q) return tree;
  const hit = (s: string) => s.toLowerCase().includes(q);
  const designs = (list: DesignSummary[]) => list.filter((d) => hit(d.name) || hit(d.shortDescription));
  const folders = (list: FolderNode[]): FolderNode[] =>
    list.flatMap((n) => {
      if (hit(n.folder.name) || hit(n.folder.description)) return [n];
      const sub = { folder: n.folder, folders: folders(n.folders), designs: designs(n.designs) };
      return sub.folders.length || sub.designs.length ? [sub] : [];
    });
  return { folders: folders(tree.folders), designs: designs(tree.designs) };
}

/** The node of folder `id` (null = the top level, returned as a pseudo node without a folder). */
export function findFolderNode(tree: FolderTree, id: string | null): FolderTree | FolderNode | null {
  if (!id) return tree;
  const walk = (list: FolderNode[]): FolderNode | null => {
    for (const n of list) {
      if (n.folder.id === id) return n;
      const hit = walk(n.folders);
      if (hit) return hit;
    }
    return null;
  };
  return walk(tree.folders);
}

/** Every design in a (sub)tree, depth first. */
export function allDesigns(node: FolderTree | FolderNode): DesignSummary[] {
  return [...node.designs, ...node.folders.flatMap(allDesigns)];
}

/** Every folder in a (sub)tree, depth first. */
export function allFolderNodes(node: FolderTree | FolderNode): FolderNode[] {
  return node.folders.flatMap((n) => [n, ...allFolderNodes(n)]);
}

/** The folders from the top level down to `id` (inclusive). Unknown id → []. */
export function folderAncestors(folders: Folder[], id: string | null): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: Folder[] = [];
  const seen = new Set<string>();
  for (let f = id ? byId.get(id) : undefined; f && !seen.has(f.id); f = f.parentId ? byId.get(f.parentId) : undefined) {
    seen.add(f.id);
    out.unshift(f);
  }
  return out;
}

export type DesignSort = "updated" | "name" | "tables" | "created";

/** Sorted copy of designs. Updated / created / tables are newest or largest first; name is A→Z. */
export function sortDesigns(list: DesignSummary[], sort: DesignSort): DesignSummary[] {
  const out = [...list];
  if (sort === "name") out.sort(byName);
  else if (sort === "tables") out.sort((a, b) => b.tableCount - a.tableCount || byName(a, b));
  else if (sort === "created") out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return out;
}

/** One row / card of a folder's contents. */
export type TreeEntry = { kind: "folder"; node: FolderNode } | { kind: "design"; design: DesignSummary };

/**
 * The order to show a folder's contents in. With `foldersFirst`, folders (by name) come before designs (in `sort`
 * order). Otherwise both are mixed in one `sort` order: by name A→Z; or newest / largest first, where a folder's
 * table count is the number of designs inside it.
 */
export function orderEntries(folders: FolderNode[], designs: DesignSummary[], sort: DesignSort, foldersFirst: boolean): TreeEntry[] {
  const fs: TreeEntry[] = [...folders].sort((a, b) => byName(a.folder, b.folder)).map((node) => ({ kind: "folder", node }));
  const ds: TreeEntry[] = sortDesigns(designs, sort).map((design) => ({ kind: "design", design }));
  if (foldersFirst) return [...fs, ...ds];
  const name = (e: TreeEntry) => (e.kind === "folder" ? e.node.folder.name : e.design.name);
  const key = (e: TreeEntry): string | number => {
    const x = e.kind === "folder" ? e.node.folder : e.design;
    if (sort === "updated") return x.updatedAt;
    if (sort === "created") return x.createdAt;
    if (sort === "tables") return e.kind === "folder" ? countDesigns(e.node) : e.design.tableCount;
    return "";
  };
  const cmpName = (a: TreeEntry, b: TreeEntry) => byName({ name: name(a) }, { name: name(b) });
  return [...fs, ...ds].sort((a, b) => {
    if (sort === "name") return cmpName(a, b);
    const ka = key(a), kb = key(b);
    const c = typeof ka === "number" ? (kb as number) - ka : String(kb).localeCompare(String(ka));
    return c || cmpName(a, b);
  });
}
