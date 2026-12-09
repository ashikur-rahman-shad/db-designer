import {
  accessFor, accessMap, allows, nodeKey, sharingKind, type Access, type AclEntry, type FilesData, type NodeType, type SharedItem,
  type SharingInfo, type Viewer,
} from "@/domain/access";
import { getDb } from "./db";
import { designRepository } from "./designRepository";
import { folderRepository } from "./folderRepository";
import { userRepository } from "./userRepository";
import { HttpError } from "./auth";

interface EntryRow { node_type: NodeType; node_id: string; subject_type: AclEntry["subjectType"]; subject_id: number; level: AclEntry["level"] }
const toEntry = (r: EntryRow): AclEntry => ({ subjectType: r.subject_type, subjectId: r.subject_id, level: r.level });

/**
 * Sharing configs (`acl_nodes` + `acl_entries`) and the permission checks built on them. The rules themselves are pure
 * (`domain/access.ts`); this module loads what they need.
 */
export const accessRepository = {
  /** The item's own config: its grants ([] = private), or null when it inherits. */
  config(type: NodeType, id: string): AclEntry[] | null {
    const db = getDb();
    if (!db.prepare("SELECT 1 FROM acl_nodes WHERE node_type = ? AND node_id = ?").get(type, id)) return null;
    return (db.prepare("SELECT * FROM acl_entries WHERE node_type = ? AND node_id = ? ORDER BY subject_type, subject_id").all(type, id) as EntryRow[]).map(toEntry);
  },

  /** Every own config in one owner's tree, by `nodeKey`. */
  configsOfOwner(ownerId: number): Map<string, AclEntry[]> {
    const db = getDb();
    const nodes = db.prepare(`
      SELECT n.node_type, n.node_id FROM acl_nodes n
      WHERE (n.node_type = 'folder' AND n.node_id IN (SELECT id FROM folders WHERE owner_id = ?))
         OR (n.node_type = 'design' AND n.node_id IN (SELECT id FROM designs WHERE owner_id = ?))
    `).all(ownerId, ownerId) as { node_type: NodeType; node_id: string }[];
    const out = new Map<string, AclEntry[]>(nodes.map((n) => [nodeKey(n.node_type, n.node_id), []]));
    if (!nodes.length) return out;
    const rows = db.prepare(`
      SELECT e.* FROM acl_entries e
      WHERE (e.node_type = 'folder' AND e.node_id IN (SELECT id FROM folders WHERE owner_id = ?))
         OR (e.node_type = 'design' AND e.node_id IN (SELECT id FROM designs WHERE owner_id = ?))
      ORDER BY e.subject_type, e.subject_id
    `).all(ownerId, ownerId) as EntryRow[];
    for (const r of rows) out.get(nodeKey(r.node_type, r.node_id))?.push(toEntry(r));
    return out;
  },

  /** Gives the item a config of its own (`entries`, [] = private), or makes it inherit again (null). */
  setConfig(type: NodeType, id: string, entries: AclEntry[] | null): void {
    const db = getDb();
    db.transaction(() => {
      db.prepare("DELETE FROM acl_nodes WHERE node_type = ? AND node_id = ?").run(type, id); // entries cascade
      if (!entries) return;
      db.prepare("INSERT INTO acl_nodes (node_type, node_id, updated_at) VALUES (?, ?, ?)").run(type, id, new Date().toISOString());
      const add = db.prepare("INSERT INTO acl_entries (node_type, node_id, subject_type, subject_id, level) VALUES (?, ?, ?, ?, ?)");
      for (const e of entries) {
        // Grants for users / groups that do not exist are dropped.
        if (e.subjectType === "user" && !userRepository.get(e.subjectId)) continue;
        if (e.subjectType === "group" && !userRepository.group(e.subjectId)) continue;
        add.run(type, id, e.subjectType, e.subjectId, e.level);
      }
    })();
  },

  ownerOf(type: NodeType, id: string): number | null {
    return type === "folder" ? folderRepository.ownerOf(id) : designRepository.ownerOf(id);
  },

  /** The folders above an item, nearest first. */
  foldersAbove(type: NodeType, id: string): { id: string; name: string }[] {
    let folderId = type === "folder" ? folderRepository.get(id)?.parentId ?? null : folderRepository.folderOfDesign(id);
    const out: { id: string; name: string }[] = [];
    const seen = new Set<string>();
    while (folderId && !seen.has(folderId)) {
      seen.add(folderId);
      const f = folderRepository.get(folderId);
      if (!f) break;
      out.push({ id: f.id, name: f.name });
      folderId = f.parentId;
    }
    return out;
  },

  /** The configs from the item up to the top (null = inherits), for `accessFor`. */
  chain(type: NodeType, id: string): (AclEntry[] | null)[] {
    return [this.config(type, id), ...this.foldersAbove(type, id).map((f) => this.config("folder", f.id))];
  },

  /** What the viewer may do with the item: null = nothing (or it does not exist). */
  accessTo(viewer: Viewer | null, type: NodeType, id: string): Access | null {
    const owner = this.ownerOf(type, id);
    if (owner === null) return null;
    return accessFor(viewer, owner, this.chain(type, id));
  },

  /**
   * Throws unless the viewer has at least `need` on the item: 404 when it does not exist, 401 when a login might help,
   * 403 otherwise. Returns the access and the owner.
   */
  require(viewer: Viewer | null, type: NodeType, id: string, need: Access): { access: Access; ownerId: number } {
    const owner = this.ownerOf(type, id);
    if (owner === null) throw new HttpError(404, `${type === "folder" ? "Folder" : "Design"} not found.`);
    const access = accessFor(viewer, owner, this.chain(type, id));
    if (allows(access, need)) return { access: access!, ownerId: owner };
    if (!viewer) throw new HttpError(401, "Please log in.");
    throw new HttpError(403, need === "owner" ? "Only the owner can do this." : `You do not have permission to ${need === "edit" ? "edit" : "open"} this.`);
  },

  /** The Share dialog's data for an item. */
  sharing(type: NodeType, id: string): SharingInfo | null {
    const owner = this.ownerOf(type, id);
    if (owner === null) return null;
    let inherited: AclEntry[] = [];
    let inheritedFrom: SharingInfo["inheritedFrom"] = null;
    for (const f of this.foldersAbove(type, id)) {
      const c = this.config("folder", f.id);
      if (c) { inherited = c; inheritedFrom = f; break; }
    }
    return { nodeType: type, nodeId: id, ownerId: owner, own: this.config(type, id), inherited, inheritedFrom };
  },

  /** One owner's files, filtered to what the viewer may see. */
  files(viewer: Viewer | null, ownerId: number): FilesData {
    const tree = folderRepository.tree(ownerId);
    const designs = designRepository.list(ownerId);
    const configs = this.configsOfOwner(ownerId);
    const access = accessMap(viewer, ownerId, tree.folders, designs.map((d) => d.id), tree.placements, configs);
    const canSee = (type: NodeType, id: string) => access.has(nodeKey(type, id));
    const folders = tree.folders
      .filter((f) => canSee("folder", f.id))
      // A folder whose parent is hidden shows at the top level; the hidden parent's id is not given away.
      .map((f) => (f.parentId && !canSee("folder", f.parentId) ? { ...f, parentId: null } : f));
    const placements = Object.fromEntries(Object.entries(tree.placements).filter(([d, f]) => canSee("design", d) && canSee("folder", f)));
    const isOwner = !!viewer && (viewer.isAdmin || viewer.id === ownerId);
    return {
      owner: { id: ownerId, name: userRepository.names([ownerId]).get(ownerId) ?? `User ${ownerId}` },
      designs: designs.filter((d) => canSee("design", d.id)),
      folders,
      placements,
      access: Object.fromEntries(access),
      sharing: isOwner ? Object.fromEntries([...configs].map(([k, v]) => [k, sharingKind(v)])) : {},
    };
  },

  /** Items shared with the viewer by name or through one of their groups (directly, not by inheritance). */
  sharedWith(viewer: Viewer): SharedItem[] {
    const db = getDb();
    const groups = viewer.groupIds.length ? viewer.groupIds.map(() => "?").join(",") : "NULL";
    const rows = db.prepare(`
      SELECT DISTINCT node_type, node_id FROM acl_entries
      WHERE (subject_type = 'user' AND subject_id = ?) OR (subject_type = 'group' AND subject_id IN (${groups}))
    `).all(viewer.id, ...viewer.groupIds) as { node_type: NodeType; node_id: string }[];
    const out: SharedItem[] = [];
    for (const r of rows) {
      const access = this.accessTo(viewer, r.node_type, r.node_id);
      if (!access) continue;
      const owner = this.ownerOf(r.node_type, r.node_id)!;
      if (owner === viewer.id) continue;
      const item = r.node_type === "folder" ? folderRepository.get(r.node_id) : designRepository.get(r.node_id);
      if (!item) continue;
      out.push({ nodeType: r.node_type, id: item.id, name: item.name, ownerId: owner, ownerName: "", access, updatedAt: item.updatedAt });
    }
    const names = userRepository.names(out.map((o) => o.ownerId));
    for (const o of out) o.ownerName = names.get(o.ownerId) ?? `User ${o.ownerId}`;
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
};
