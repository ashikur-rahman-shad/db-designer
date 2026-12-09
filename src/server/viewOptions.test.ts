import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dbd-vo-"));
process.env.DB_PATH = path.join(dir, "t.db");

describe("remembered view options (database)", async () => {
  const { settingsRepository } = await import("./settingsRepository");
  const { designRepository } = await import("./designRepository");
  const { versionRepository } = await import("./versionRepository");
  const { newTable, newColumn, newGroup } = await import("@/domain/factory");
  const { DEFAULT_VIEW_OPTIONS } = await import("@/domain/viewOptions");
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("null until set; merges patches; ignores junk; survives a new connection's read", () => {
    expect(settingsRepository.getViewOptions()).toBeNull();
    const a = settingsRepository.setViewOptions({ showGrid: false });
    expect(a).toMatchObject({ showGrid: false, viewMode: "logical", panelOpen: true });
    settingsRepository.setViewOptions({ viewMode: "logical", panelOpen: false, showLabels: "yes", bogus: 1 });
    expect(settingsRepository.getViewOptions()).toEqual({ ...DEFAULT_VIEW_OPTIONS, viewMode: "logical", showGrid: false, panelOpen: false });
    // rendering settings are software-wide as well, validated and clamped
    settingsRepository.setViewOptions({ cornerRadius: 99, lineColor: "red", defaultTableColor: "#ef4444", logicalMandatory: ["pk", "nope", "pk", "nn"], labelDirection: "child-to-parent" });
    expect(settingsRepository.getViewOptions()).toMatchObject({
      cornerRadius: 30, lineColor: DEFAULT_VIEW_OPTIONS.lineColor, defaultTableColor: "#ef4444", logicalMandatory: ["pk", "nn"], labelDirection: "child-to-parent", showGrid: false,
    });
  });

  it("collapsed groups and legacy settings blocks do not count as a modification of a version", () => {
    const d = designRepository.create({ name: "D" });
    const g = newGroup({ name: "G", items: [newColumn({ name: "a" })] });
    designRepository.update(d.id, { data: { ...d.data, tables: [newTable({ name: "t", items: [g] })] } });
    versionRepository.create(d.id);
    expect(versionRepository.info(d.id).changedSinceVersion).toBe(false);

    const cur = designRepository.get(d.id)!;
    (cur.data as unknown as { settings: unknown }).settings = { showGrid: false, cornerRadius: 2 }; // as rows written by older versions
    (cur.data.tables[0].items[0] as ReturnType<typeof newGroup>).collapsed = true;
    designRepository.update(d.id, { data: cur.data });
    expect(versionRepository.info(d.id).changedSinceVersion).toBe(false);

    cur.data.tables[0].name = "renamed";
    designRepository.update(d.id, { data: cur.data });
    expect(versionRepository.info(d.id).changedSinceVersion).toBe(true);
  });

  it("a long-lived connection created before app_settings existed upgrades itself", async () => {
    const { getDb } = await import("./db");
    getDb().exec("DROP TABLE app_settings");
    (globalThis as unknown as { __dbdSchema?: number }).__dbdSchema = 1; // simulate the old schema version
    expect(settingsRepository.getViewOptions()).toBeNull(); // table is recreated instead of throwing
    expect(settingsRepository.setViewOptions({ showGrid: false }).showGrid).toBe(false);
  });
});
