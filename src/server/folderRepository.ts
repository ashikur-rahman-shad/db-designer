import { randomUUID } from "node:crypto";
import { ADMIN_ID } from "@/domain/access";
import { isWithin } from "@/domain/folderTree";
import type { Folder, FolderTreeData } from "@/domain/types";
import { getDb } from "./db";

interface Row { id: string; name: string; description: string | null; parent_id: string | null; created_at: string; updated_at: string; owner_id: number }

const toFolder = (r: Row): Folder => ({
  id: r.id, name: r.name, description: r.description ?? "", parentId: r.parent_id, createdAt: r.created_at, updatedAt: r.updated_at,
});

export class FolderError extends Error {}

/**
 * The home page's folder tree: virtual folders plus `folder_items`, which place designs (by id) in folders. It never
 * reads or writes the `designs` table, so moving a design between folders leaves the design itself untouched.
 */
export const folderRepository = {
  /**
   * Folders and design placements (designId → folderId; designs not listed are at the top level) of one owner's tree
   * (of every tree when `ownerId` is omitted).
   */
  tree(ownerId?: number): FolderTreeData {
    const items = (ownerId === undefined
      ? getDb().prepare("SELECT design_id, folder_id FROM folder_items").all()
      : getDb().prepare("SELECT i.design_id, i.folder_id FROM folder_items i JOIN folders f ON f.id = i.folder_id WHERE f.owner_id = ?").all(ownerId)) as { design_id: string; folder_id: string }[];
    return { folders: this.list(ownerId), placements: Object.fromEntries(items.map((r) => [r.design_id, r.folder_id])) };
  },

  list(ownerId?: number): Folder[] {
    const rows = ownerId === undefined
      ? getDb().prepare("SELECT * FROM folders ORDER BY name COLLATE NOCASE").all()
      : getDb().prepare("SELECT * FROM folders WHERE owner_id = ? ORDER BY name COLLATE NOCASE").all(ownerId);
    return (rows as Row[]).map(toFolder);
  },

  /** The owner's user id, or null when the folder does not exist. */
  ownerOf(id: string): number | null {
    const r = getDb().prepare("SELECT owner_id FROM folders WHERE id = ?").get(id) as { owner_id: number } | undefined;
    return r ? r.owner_id : null;
  },

  get(id: string): Folder | null {
    const r = getDb().prepare("SELECT * FROM folders WHERE id = ?").get(id) as Row | undefined;
    return r ? toFolder(r) : null;
  },

  /**
   * Creates a folder. Inside a folder it belongs to that folder's owner; at the top level to `ownerId` (default: the
   * superadmin). A tree only ever holds one owner's items.
   */
  create(name: string, parentId: string | null = null, description = "", ownerId: number = ADMIN_ID): Folder {
    const now = new Date().toISOString();
    const id = randomUUID();
    const parent = parentId && this.get(parentId) ? parentId : null;
    const owner = parent ? this.ownerOf(parent)! : ownerId;
    getDb()
      .prepare("INSERT INTO folders (id, name, description, parent_id, created_at, updated_at, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, name.trim() || "New folder", description.trim(), parent, now, now, owner);
    return this.get(id)!;
  },

  rename(id: string, name: string): Folder | null {
    if (!name.trim()) throw new FolderError("Folder name is required");
    getDb().prepare("UPDATE folders SET name = ?, updated_at = ? WHERE id = ?").run(name.trim(), new Date().toISOString(), id);
    return this.get(id);
  },

  /** Set the folder's description ('' clears it). */
  describe(id: string, description: string): Folder | null {
    getDb().prepare("UPDATE folders SET description = ?, updated_at = ? WHERE id = ?").run(description.trim(), new Date().toISOString(), id);
    return this.get(id);
  },

  /** Move a folder (with everything in it) under another folder, or to the top level (null). Refuses to move it into itself. */
  move(id: string, parentId: string | null): Folder | null {
    if (!this.get(id)) return null;
    if (parentId && !this.get(parentId)) throw new FolderError("Target folder not found");
    if (parentId && this.ownerOf(parentId) !== this.ownerOf(id)) throw new FolderError("A folder can only be moved within its owner's files");
    if (parentId && isWithin(this.list(), parentId, id)) throw new FolderError("A folder cannot be moved into itself");
    getDb().prepare("UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?").run(parentId, new Date().toISOString(), id);
    return this.get(id);
  },

  /** The folder a design is placed in (null = top level). */
  folderOfDesign(designId: string): string | null {
    const r = getDb().prepare("SELECT folder_id FROM folder_items WHERE design_id = ?").get(designId) as { folder_id: string } | undefined;
    return r?.folder_id ?? null;
  },

  /**
   * Place a design in a folder, or at the top level (null). Only `folder_items` changes. Returns false when the design
   * does not exist; throws when the folder does not.
   */
  placeDesign(designId: string, folderId: string | null): boolean {
    const db = getDb();
    if (!db.prepare("SELECT 1 FROM designs WHERE id = ?").get(designId)) return false;
    if (folderId === null) {
      db.prepare("DELETE FROM folder_items WHERE design_id = ?").run(designId);
      return true;
    }
    if (!this.get(folderId)) throw new FolderError("Target folder not found");
    const owner = (db.prepare("SELECT owner_id FROM designs WHERE id = ?").get(designId) as { owner_id: number }).owner_id;
    if (this.ownerOf(folderId) !== owner) throw new FolderError("A design can only be moved within its owner's files");
    db.prepare(
      "INSERT INTO folder_items (design_id, folder_id, updated_at) VALUES (?, ?, ?) ON CONFLICT(design_id) DO UPDATE SET folder_id = excluded.folder_id, updated_at = excluded.updated_at",
    ).run(designId, folderId, new Date().toISOString());
    return true;
  },

  /** Deletes only the folder: its sub-folders and designs move up to its parent. No design is ever deleted here. */
  delete(id: string): boolean {
    const f = this.get(id);
    if (!f) return false;
    const db = getDb();
    db.transaction(() => {
      db.prepare("UPDATE folders SET parent_id = ? WHERE parent_id = ?").run(f.parentId, id);
      if (f.parentId) db.prepare("UPDATE folder_items SET folder_id = ? WHERE folder_id = ?").run(f.parentId, id);
      else db.prepare("DELETE FROM folder_items WHERE folder_id = ?").run(id);
      db.prepare("DELETE FROM acl_nodes WHERE node_type = 'folder' AND node_id = ?").run(id);
      db.prepare("DELETE FROM folders WHERE id = ?").run(id);
    })();
    return true;
  },
};
