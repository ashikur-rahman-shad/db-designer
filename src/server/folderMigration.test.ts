import { afterAll, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dbd-foldermig-"));
const file = path.join(dir, "t.db");
process.env.DB_PATH = file;

// The short-lived layout: `designs.folder_id`, with versions that must survive the table rebuild.
const old = new Database(file);
old.pragma("foreign_keys = ON");
old.exec(`
  CREATE TABLE designs (id TEXT PRIMARY KEY, name TEXT NOT NULL, short_description TEXT NOT NULL DEFAULT '',
    long_description TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL);
  CREATE TABLE design_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, design_id TEXT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
    version INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, short_description TEXT NOT NULL DEFAULT '',
    long_description TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (design_id, version));
  CREATE TABLE folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  INSERT INTO folders VALUES ('f1', 'Banking', NULL, 'c', 'u');
  INSERT INTO designs VALUES ('d1', 'In folder', 's', 'l', '{"tables":[]}', '2026-01-01', '2026-01-02', 'f1');
  INSERT INTO designs VALUES ('d2', 'Top', '', '', '{"tables":[]}', '2026-01-01', '2026-01-03', NULL);
  INSERT INTO design_versions (design_id, version, name, data, created_at) VALUES ('d1', 1, 'In folder', '{}', 'x');
`);
old.close();

describe("migration from designs.folder_id", async () => {
  const { getDb } = await import("./db");
  const { folderRepository } = await import("./folderRepository");
  const { designRepository } = await import("./designRepository");
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("moves placements into folder_items, drops the column, keeps designs and versions, writes a backup", () => {
    const db = getDb();
    const cols = (db.prepare("PRAGMA table_info(designs)").all() as { name: string }[]).map((c) => c.name);
    // folder_id dropped; owner_id added by the later owners migration (existing designs go to the super admin, user 0).
    expect(cols).toEqual(["id", "name", "short_description", "long_description", "data", "created_at", "updated_at", "owner_id"]);
    expect(designRepository.ownerOf("d1")).toBe(0);
    expect(folderRepository.ownerOf("f1")).toBe(0);
    expect(folderRepository.tree().placements).toEqual({ d1: "f1" });
    expect(folderRepository.get("f1")).toMatchObject({ name: "Banking", description: "" }); // column added to the old folders table
    expect(designRepository.get("d1")).toMatchObject({ name: "In folder", shortDescription: "s", updatedAt: "2026-01-02" });
    expect(designRepository.list()).toHaveLength(2);
    expect(db.prepare("SELECT COUNT(*) AS n FROM design_versions").get()).toEqual({ n: 1 });
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(fs.readdirSync(dir).some((n) => n.includes("before-folder-items") && n.endsWith(".bak"))).toBe(true);
    expect(fs.readdirSync(dir).some((n) => n.includes("before-owners") && n.endsWith(".bak"))).toBe(true);

    // Foreign keys still point at the rebuilt table: deleting a design cascades to its versions and placement.
    designRepository.delete("d1");
    expect(db.prepare("SELECT COUNT(*) AS n FROM design_versions").get()).toEqual({ n: 0 });
    expect(folderRepository.tree().placements).toEqual({});
  });
});
