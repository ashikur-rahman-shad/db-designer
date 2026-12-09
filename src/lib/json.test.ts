import { describe, expect, it } from "vitest";
import { newColumn, newTable } from "@/domain/factory";
import type { DesignData } from "@/domain/types";
import { exportJson, parseJson } from "./json";

describe("json round trip", () => {
  it("keeps table groups and assignments, and drops dangling group ids", () => {
    const a = newTable({ name: "a", groupId: "g1", items: [newColumn({ name: "id" })] });
    const b = newTable({ name: "b", groupId: "missing", items: [newColumn({ name: "id" })] });
    const data: DesignData = { tableGroups: [{ id: "g1", name: "Core", description: "d" }], tables: [a, b], relationships: [], regions: [], scenarios: [], scenarioGroups: [] };
    const r = parseJson(exportJson({ name: "x", shortDescription: "", longDescription: "" }, data));
    expect(r.data.tableGroups).toEqual([{ id: "g1", name: "Core", description: "d" }]);
    expect(r.data.tables[0].groupId).toBe("g1");
    expect(r.data.tables[1].groupId).toBeNull();
  });
});

describe("regions in JSON", () => {
  it("round-trips a region and drops ones that are not a shape", () => {
    const t = newTable({ name: "a", items: [newColumn({ name: "id" })] });
    const region = {
      id: "r1", label: "Billing", description: "invoices & co", showDescription: true, color: "#10b981",
      points: [{ x: 0, y: 0 }, { x: 160, y: 0 }, { x: 160, y: 160 }, { x: 0, y: 160 }],
      fillOpacity: 0.2, strokeOpacity: 0.8, strokeWidth: 3, labelPos: null,
    };
    const data: DesignData = { tableGroups: [], tables: [t], relationships: [], regions: [region], scenarios: [], scenarioGroups: [] };
    const text = exportJson({ name: "x", shortDescription: "", longDescription: "" }, data);
    expect(parseJson(text).data.regions).toEqual([region]);
    const raw = JSON.parse(text);
    raw.regions.push({ id: "r2", points: [{ x: 0, y: 0 }, { x: 80, y: 80 }] });
    expect(parseJson(JSON.stringify(raw)).data.regions.map((r) => r.id)).toEqual(["r1"]);
  });

  it("a file without a regions block simply has none", () => {
    const text = exportJson({ name: "x", shortDescription: "", longDescription: "" }, { tableGroups: [], tables: [], relationships: [], regions: [], scenarios: [], scenarioGroups: [] });
    const raw = JSON.parse(text);
    delete raw.regions;
    expect(parseJson(JSON.stringify(raw)).data.regions).toEqual([]);
  });
});

describe("indexes in JSON", () => {
  it("round-trips indexes and drops invalid ones", async () => {
    const { newColumn, newTable } = await import("@/domain/factory");
    const { exportJson, parseJson } = await import("./json");
    const a = newColumn({ name: "a" }), b = newColumn({ name: "b" });
    const t = newTable({ items: [a, b], indexes: [{ id: "i1", name: "ux", columnIds: [a.id, b.id], unique: true }] });
    const meta = { name: "D", shortDescription: "", longDescription: "" };
    const text = exportJson(meta, { tableGroups: [], tables: [t], relationships: [], regions: [], scenarios: [], scenarioGroups: [] });
    expect(parseJson(text).data.tables[0].indexes).toEqual(t.indexes);
    const raw = JSON.parse(text);
    raw.tables[0].indexes.push({ id: "bad", columnIds: ["ghost"] }, { id: "bad2" });
    expect(parseJson(JSON.stringify(raw)).data.tables[0].indexes).toHaveLength(1);
  });
});
