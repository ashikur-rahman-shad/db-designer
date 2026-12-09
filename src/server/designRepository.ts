import { randomUUID } from "node:crypto";
import { ADMIN_ID } from "@/domain/access";
import { emptyDesignData, normalizeDesignData } from "@/domain/factory";
import type { Design, DesignData, DesignMeta, DesignSummary } from "@/domain/types";
import { getDb } from "./db";

interface Row {
  id: string;
  name: string;
  short_description: string;
  long_description: string;
  data: string;
  created_at: string;
  updated_at: string;
  owner_id: number;
}

const toDesign = (r: Row): Design => ({
  id: r.id,
  name: r.name,
  shortDescription: r.short_description,
  longDescription: r.long_description,
  data: normalizeDesignData(JSON.parse(r.data)),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const designRepository = {
  /** Summaries of one owner's designs (every owner's when `ownerId` is omitted). */
  list(ownerId?: number): DesignSummary[] {
    const rows = (ownerId === undefined
      ? getDb().prepare("SELECT * FROM designs ORDER BY updated_at DESC").all()
      : getDb().prepare("SELECT * FROM designs WHERE owner_id = ? ORDER BY updated_at DESC").all(ownerId)) as Row[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      shortDescription: r.short_description,
      longDescription: r.long_description,
      tableCount: (JSON.parse(r.data).tables ?? []).length,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  get(id: string): Design | null {
    const r = getDb().prepare("SELECT * FROM designs WHERE id = ?").get(id) as Row | undefined;
    return r ? toDesign(r) : null;
  },

  /** The owner's user id, or null when the design does not exist. */
  ownerOf(id: string): number | null {
    const r = getDb().prepare("SELECT owner_id FROM designs WHERE id = ?").get(id) as { owner_id: number } | undefined;
    return r ? r.owner_id : null;
  },

  /** Creates a design owned by `ownerId` (default: the superadmin). */
  create(meta: Partial<DesignMeta> & { data?: DesignData; ownerId?: number }): Design {
    const now = new Date().toISOString();
    const id = randomUUID();
    getDb()
      .prepare("INSERT INTO designs (id, name, short_description, long_description, data, created_at, updated_at, owner_id) VALUES (@id, @name, @short, @long, @data, @now, @now, @owner)")
      .run({
        id,
        owner: meta.ownerId ?? ADMIN_ID,
        name: meta.name?.trim() || "Untitled design",
        short: meta.shortDescription ?? "",
        long: meta.longDescription ?? "",
        data: JSON.stringify(meta.data ?? emptyDesignData()),
        now,
      });
    return this.get(id)!;
  },

  update(id: string, patch: Partial<DesignMeta> & { data?: DesignData }): Design | null {
    const cur = this.get(id);
    if (!cur) return null;
    getDb()
      .prepare(
        "UPDATE designs SET name=@name, short_description=@short, long_description=@long, data=@data, updated_at=@now WHERE id=@id",
      )
      .run({
        id,
        name: patch.name?.trim() || cur.name,
        short: patch.shortDescription ?? cur.shortDescription,
        long: patch.longDescription ?? cur.longDescription,
        data: JSON.stringify(patch.data ?? cur.data),
        now: new Date().toISOString(),
      });
    return this.get(id);
  },

  /**
   * Copy a design's latest state under a unique "(copy)" name, owned by `ownerId` (default: the original's owner).
   * Version history is not copied.
   */
  duplicate(id: string, ownerId?: number): Design | null {
    const src = this.get(id);
    if (!src) return null;
    const owner = ownerId ?? this.ownerOf(id) ?? ADMIN_ID;
    const names = new Set((getDb().prepare("SELECT name FROM designs WHERE owner_id = ?").all(owner) as { name: string }[]).map((r) => r.name));
    let name = `${src.name} (copy)`;
    for (let n = 2; names.has(name); n++) name = `${src.name} (copy ${n})`;
    return this.create({
      name,
      shortDescription: src.shortDescription,
      longDescription: src.longDescription,
      data: structuredClone(src.data),
      ownerId: owner,
    });
  },

  /** Deletes the design (versions and folder placement cascade) and its sharing config. */
  delete(id: string): boolean {
    const db = getDb();
    let changed = 0;
    db.transaction(() => {
      db.prepare("DELETE FROM acl_nodes WHERE node_type = 'design' AND node_id = ?").run(id);
      changed = db.prepare("DELETE FROM designs WHERE id = ?").run(id).changes;
    })();
    return changed > 0;
  },
};
