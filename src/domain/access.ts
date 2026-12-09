import type { DesignSummary, Folder } from "./types";

/**
 * Users, sharing and permissions: pure rules shared by server and client (no database, no React).
 *
 * Every folder and design has an owner (a user id; 0 = the superadmin from the env). Whether anyone else may open it
 * is decided by its **sharing config**: a list of grants, or none of its own, in which case it inherits the config of
 * the folder it sits in (and so on up). An item with no config anywhere above it is private. A config with no grants is
 * private too, so a child can be made private inside a shared folder.
 */

/** The superadmin's user id. Its credentials live in the env (`ADMIN_EMAIL`, `ADMIN_PASSWORD`), not in `users`. */
export const ADMIN_ID = 0;

export type AccessLevel = "view" | "edit";
/** What someone may do with an item: the owner (and the superadmin) may do anything, including sharing and deleting. */
export type Access = AccessLevel | "owner";
/**
 * Who a grant is for: `public` = anyone, even without logging in; `registered` = any logged-in user; `user` / `group` =
 * the selected user or user group (the "custom" assignment).
 */
export type SubjectType = "public" | "registered" | "user" | "group";
export type NodeType = "folder" | "design";

export interface AclEntry {
  subjectType: SubjectType;
  /** The user or group id; 0 for `public` / `registered`. */
  subjectId: number;
  level: AccessLevel;
}

/** The person looking: null when not logged in. */
export interface Viewer {
  id: number;
  groupIds: number[];
  isAdmin: boolean;
}

/** The logged-in user as the client sees it. */
export interface SessionUser {
  id: number;
  name: string;
  email: string;
  isAdmin: boolean;
}

export interface UserSummary { id: number; name: string; email: string }
export interface UserGroup { id: number; name: string; description: string; memberIds: number[] }

/** The sharing settings of one item, as edited in the Share dialog. */
export interface SharingInfo {
  nodeType: NodeType;
  nodeId: string;
  ownerId: number;
  /** null = inherits from its folder. */
  own: AclEntry[] | null;
  /** What applies when it inherits: the nearest config above it ([] = private), and the folder it comes from (null = none: private by default). */
  inherited: AclEntry[];
  inheritedFrom: { id: string; name: string } | null;
}

/** One owner's files as a viewer may see them: only the items they can open, with what they may do with each. */
export interface FilesData {
  owner: { id: number; name: string };
  designs: DesignSummary[];
  folders: Folder[];
  /** designId → folderId (only folders the viewer can see; other designs show at the top level). */
  placements: Record<string, string>;
  /** `nodeKey` → access. Every listed item has one. */
  access: Record<string, Access>;
  /** `nodeKey` → the item's own sharing state, for items with a config of their own (owners only). */
  sharing: Record<string, "private" | "shared" | "public">;
}

/** An item shared with the viewer by name or through a group (not merely public / for every logged-in user). */
export interface SharedItem {
  nodeType: NodeType;
  id: string;
  name: string;
  ownerId: number;
  ownerName: string;
  access: Access;
  updatedAt: string;
}

const RANK: Record<Access, number> = { view: 1, edit: 2, owner: 3 };

/** The stronger of two access levels (null = none). */
export function maxAccess<T extends Access | null>(a: T, b: T): T {
  if (!a) return b;
  if (!b) return a;
  return RANK[a] >= RANK[b] ? a : b;
}

/** True when `have` allows at least `need`. */
export function allows(have: Access | null | undefined, need: Access): boolean {
  return !!have && RANK[have] >= RANK[need];
}

/** Does this grant apply to the viewer? */
export function entryMatches(e: AclEntry, viewer: Viewer | null): boolean {
  switch (e.subjectType) {
    case "public": return true;
    case "registered": return !!viewer;
    case "user": return !!viewer && viewer.id === e.subjectId;
    case "group": return !!viewer && viewer.groupIds.includes(e.subjectId);
  }
}

/** The level a set of grants gives the viewer (the strongest matching grant), or null. */
export function levelFromEntries(entries: AclEntry[], viewer: Viewer | null): AccessLevel | null {
  let best: AccessLevel | null = null;
  for (const e of entries) if (entryMatches(e, viewer)) best = maxAccess(best, e.level);
  return best;
}

/**
 * Access to one item. `chain` is the sharing configs from the item itself up to the top of the tree (null = inherits);
 * the first config found decides. The owner and the superadmin may always do anything.
 */
export function accessFor(viewer: Viewer | null, ownerId: number, chain: (AclEntry[] | null)[]): Access | null {
  if (viewer && (viewer.isAdmin || viewer.id === ownerId)) return "owner";
  for (const config of chain) if (config) return levelFromEntries(config, viewer);
  return null; // nothing configured anywhere above: private
}

/** Sanitises grants from a request: known subjects and levels only, one grant per subject (the stronger level wins). */
export function normalizeEntries(raw: unknown): AclEntry[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, AclEntry>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const subjectType = o.subjectType as SubjectType;
    if (!["public", "registered", "user", "group"].includes(subjectType)) continue;
    const level = o.level === "edit" ? "edit" : o.level === "view" ? "view" : null;
    if (!level) continue;
    const wide = subjectType === "public" || subjectType === "registered";
    const subjectId = wide ? 0 : Number(o.subjectId);
    if (!Number.isInteger(subjectId) || subjectId < 0) continue;
    const key = `${subjectType}:${subjectId}`;
    const prev = out.get(key);
    out.set(key, { subjectType, subjectId, level: prev ? maxAccess(prev.level, level) : level });
  }
  return [...out.values()];
}

/** A one-line description of a config, e.g. "Private", "Anyone with the link can view", "3 people or groups". */
export function describeEntries(entries: AclEntry[]): string {
  if (!entries.length) return "Private (only the owner)";
  const pub = entries.find((e) => e.subjectType === "public");
  const reg = entries.find((e) => e.subjectType === "registered");
  const custom = entries.filter((e) => e.subjectType === "user" || e.subjectType === "group").length;
  const parts = [
    pub ? `anyone can ${pub.level}` : "",
    reg ? `logged-in users can ${reg.level}` : "",
    custom ? `${custom} ${custom === 1 ? "person or group" : "people or groups"}` : "",
  ].filter(Boolean);
  const s = parts.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The broad sharing state, for a small icon on items: private, shared with someone, or public. */
export function sharingKind(entries: AclEntry[]): "private" | "shared" | "public" {
  if (entries.some((e) => e.subjectType === "public")) return "public";
  return entries.length ? "shared" : "private";
}

// ---------------------------------------------------------------------------------------------------------------------
// URLs. The folder tree shows in the address: /files/<owner id>/<folder>/<sub folder>/<design>. Each segment is the
// item's name as a slug plus the start of its id ("banking-3fa85f6457"), so names may repeat and renaming an item does
// not break old links: only the id part is used to find it.

const ID_KEY_LENGTH = 10;

/** The id part used in URLs: the first hex digits of the UUID. */
export function idKey(id: string): string {
  return id.replace(/-/g, "").slice(0, ID_KEY_LENGTH).toLowerCase();
}

export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return s || "item";
}

export function segmentOf(item: { id: string; name: string }): string {
  return `${slugify(item.name)}-${idKey(item.id)}`;
}

/** The id key at the end of a URL segment (null when it has none). */
export function keyOfSegment(segment: string): string | null {
  const m = /(?:^|-)([0-9a-f]{6,32})$/i.exec(decodeURIComponent(segment));
  return m ? m[1].toLowerCase() : null;
}

export function filesHref(ownerId: number, chain: { id: string; name: string }[] = []): string {
  return `/files/${ownerId}${chain.map((c) => `/${segmentOf(c)}`).join("")}`;
}

export interface PathFolder { id: string; name: string; parentId: string | null }
export interface PathDesign { id: string; name: string }

/** The folders from the top down to `folderId` (inclusive). Stops at a missing parent or a cycle. */
export function folderChain(folders: PathFolder[], folderId: string | null): PathFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: PathFolder[] = [];
  const seen = new Set<string>();
  for (let f = folderId ? byId.get(folderId) : undefined; f && !seen.has(f.id); f = f.parentId ? byId.get(f.parentId) : undefined) {
    seen.add(f.id);
    out.unshift(f);
  }
  return out;
}

export function folderHref(ownerId: number, folders: PathFolder[], folderId: string | null): string {
  return filesHref(ownerId, folderChain(folders, folderId));
}

export function designHref(ownerId: number, folders: PathFolder[], placements: Record<string, string>, design: PathDesign): string {
  return filesHref(ownerId, [...folderChain(folders, placements[design.id] ?? null), design]);
}

export type ResolvedPath = { kind: "root" } | { kind: "folder"; id: string } | { kind: "design"; id: string };

/**
 * Finds what a /files path points to. The path is walked folder by folder (by id key; the slug part is ignored); when
 * that fails — a folder was moved, or the link skips folders the viewer cannot see — the last segment alone is looked
 * up among all of the owner's items. Null = nothing matches.
 */
export function resolveSegments(
  folders: PathFolder[], designs: PathDesign[], placements: Record<string, string>, segments: string[],
): ResolvedPath | null {
  if (!segments.length) return { kind: "root" };
  const keys = segments.map(keyOfSegment);
  if (keys.some((k) => !k)) return null;
  const matches = (id: string, key: string) => idKey(id).startsWith(key) || key.startsWith(idKey(id));
  let parent: string | null = null;
  let walked = true;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const folder = folders.find((f) => f.parentId === parent && matches(f.id, key));
    if (folder) { parent = folder.id; continue; }
    if (i === keys.length - 1) {
      const design = designs.find((d) => (placements[d.id] ?? null) === parent && matches(d.id, key));
      if (design) return { kind: "design", id: design.id };
    }
    walked = false;
    break;
  }
  if (walked && parent) return { kind: "folder", id: parent };
  const last = keys[keys.length - 1]!;
  const folder = folders.find((f) => matches(f.id, last));
  if (folder) return { kind: "folder", id: folder.id };
  const design = designs.find((d) => matches(d.id, last));
  return design ? { kind: "design", id: design.id } : null;
}

/** A safe local redirect target from a `?next=` value ("/" otherwise): never another site. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

/** Key of an item in access / sharing maps: "folder:<id>" or "design:<id>". */
export const nodeKey = (type: NodeType, id: string) => `${type}:${id}`;

/**
 * Access to every folder and design of one owner's tree at once. `configs` holds the items that have a sharing config
 * of their own (by `nodeKey`); everything else inherits from its folder. Items the viewer cannot see are left out.
 */
export function accessMap(
  viewer: Viewer | null,
  ownerId: number,
  folders: { id: string; parentId: string | null }[],
  designIds: string[],
  placements: Record<string, string>,
  configs: Map<string, AclEntry[]>,
): Map<string, Access> {
  const out = new Map<string, Access>();
  const parentOf = new Map(folders.map((f) => [f.id, f.parentId]));
  /** The config that applies to a folder (its own or the nearest above), or null = private by default. */
  const memo = new Map<string, AclEntry[] | null>();
  const effective = (folderId: string | null, seen = new Set<string>()): AclEntry[] | null => {
    if (!folderId || !parentOf.has(folderId) || seen.has(folderId)) return null;
    if (memo.has(folderId)) return memo.get(folderId)!;
    seen.add(folderId);
    const own = configs.get(nodeKey("folder", folderId));
    const result = own ?? effective(parentOf.get(folderId) ?? null, seen);
    memo.set(folderId, result);
    return result;
  };
  for (const f of folders) {
    const a = accessFor(viewer, ownerId, [effective(f.id)]);
    if (a) out.set(nodeKey("folder", f.id), a);
  }
  for (const id of designIds) {
    const a = accessFor(viewer, ownerId, [configs.get(nodeKey("design", id)) ?? null, effective(placements[id] ?? null)]);
    if (a) out.set(nodeKey("design", id), a);
  }
  return out;
}
