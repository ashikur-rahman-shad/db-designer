import { afterAll, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dbd-folders-"));
process.env.DB_PATH = path.join(dir, "t.db");

// A database made before folders existed.
const old = new Database(process.env.DB_PATH);
old.exec(`CREATE TABLE designs (id TEXT PRIMARY KEY, name TEXT NOT NULL, short_description TEXT NOT NULL DEFAULT '',
  long_description TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
old.prepare("INSERT INTO designs VALUES ('old', 'Legacy', '', '', '{\"tables\":[]}', '2026-01-01', '2026-01-01')").run();
old.close();

describe("folder tree", async () => {
  const { designRepository } = await import("./designRepository");
  const { folderRepository, FolderError } = await import("./folderRepository");
  const { getDb } = await import("./db");
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const raw = (id: string) => getDb().prepare("SELECT * FROM designs WHERE id = ?").get(id);

  it("adds the tree tables without touching designs", () => {
    expect(designRepository.list()).toMatchObject([{ id: "old", name: "Legacy" }]);
    const cols = (getDb().prepare("PRAGMA table_info(designs)").all() as { name: string }[]).map((c) => c.name);
    expect(cols).not.toContain("folder_id");
    expect(folderRepository.tree()).toEqual({ folders: [], placements: {} });
  });

  it("places designs by id; moving never changes the design row", () => {
    const a = folderRepository.create("A");
    const b = folderRepository.create("B", a.id);
    expect(b.parentId).toBe(a.id);
    expect(folderRepository.create("x", "missing").parentId).toBeNull();

    const before = raw("old");
    expect(folderRepository.placeDesign("old", b.id)).toBe(true);
    expect(folderRepository.tree().placements).toEqual({ old: b.id });
    expect(folderRepository.placeDesign("old", a.id)).toBe(true);
    expect(folderRepository.folderOfDesign("old")).toBe(a.id);
    expect(folderRepository.placeDesign("old", null)).toBe(true);
    expect(folderRepository.tree().placements).toEqual({});
    expect(raw("old")).toEqual(before); // byte-for-byte the same design row

    expect(folderRepository.placeDesign("nope", a.id)).toBe(false);
    expect(() => folderRepository.placeDesign("old", "missing")).toThrow(FolderError);
  });

  it("folders have an optional description", () => {
    const f = folderRepository.create("Docs", null, "  About things  ");
    expect(f.description).toBe("About things");
    expect(folderRepository.create("Plain").description).toBe("");
    expect(folderRepository.describe(f.id, "Changed")!.description).toBe("Changed");
    expect(folderRepository.rename(f.id, "Docs 2")!.description).toBe("Changed");
    expect(folderRepository.describe(f.id, "")!.description).toBe("");
  });

  it("deleting a design removes its placement", () => {
    const f = folderRepository.create("F");
    const d = designRepository.create({ name: "Temp" });
    folderRepository.placeDesign(d.id, f.id);
    designRepository.delete(d.id);
    expect(folderRepository.tree().placements[d.id]).toBeUndefined();
  });

  it("refuses to move a folder into itself or its descendants", () => {
    const p = folderRepository.create("P");
    const c = folderRepository.create("C", p.id);
    const g = folderRepository.create("G", c.id);
    expect(() => folderRepository.move(p.id, g.id)).toThrow(FolderError);
    expect(() => folderRepository.move(p.id, p.id)).toThrow(FolderError);
    expect(folderRepository.move(g.id, null)!.parentId).toBeNull();
    expect(folderRepository.move(p.id, g.id)!.parentId).toBe(g.id);
  });

  it("deleting a folder keeps its designs and sub-folders, moving them up a level", () => {
    const top = folderRepository.create("Top");
    const mid = folderRepository.create("Mid", top.id);
    const leaf = folderRepository.create("Leaf", mid.id);
    const d = designRepository.create({ name: "Kept" });
    const e = designRepository.create({ name: "Kept too" });
    folderRepository.placeDesign(d.id, mid.id);
    folderRepository.placeDesign(e.id, top.id);

    expect(folderRepository.delete(mid.id)).toBe(true);
    expect(folderRepository.get(mid.id)).toBeNull();
    expect(folderRepository.get(leaf.id)!.parentId).toBe(top.id);
    expect(folderRepository.folderOfDesign(d.id)).toBe(top.id);

    expect(folderRepository.delete(top.id)).toBe(true); // top level: placements go away, designs stay
    expect(folderRepository.folderOfDesign(d.id)).toBeNull();
    expect(folderRepository.folderOfDesign(e.id)).toBeNull();
    expect(designRepository.get(d.id)).not.toBeNull();
    expect(designRepository.get(e.id)).not.toBeNull();
    expect(folderRepository.delete("missing")).toBe(false);
  });
});
