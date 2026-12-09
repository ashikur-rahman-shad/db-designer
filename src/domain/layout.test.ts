import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, newColumn, newGroup, newTable } from "./factory";
import { HEADER_LINE_H, layoutTable, SQUARE, tableLayout } from "./layout";
import type { LayoutRow } from "./layout";

// The full view unless a test says otherwise (the app's default is the logical view).
const opts = { ...DEFAULT_SETTINGS, viewMode: "full" as const, descriptionStyle: "inline" as const };
const colRow = (rows: LayoutRow[], id: string) => rows.find((r) => r.type === "column" && r.id === id) as Extract<LayoutRow, { type: "column" }>;
const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

describe("layoutTable", () => {
  const long = "This is a very long description that must wrap onto several lines instead of widening the table forever";
  const id = newColumn({ name: "id", dataType: "INTEGER", primaryKey: true });
  const status = newColumn({ name: "status", dataType: "VARCHAR(20)", notNull: true, unique: true, enumValues: "draft, paid, shipped", description: long });
  const mk = (autoWidth: boolean, width = 240) => newTable({ autoWidth, width, name: "t", items: [id, status] });

  it("stacks PK / FK / tags in the key cell: one line each, only when applicable", () => {
    const l = layoutTable(mk(true), { ...opts, fkColumnIds: [id.id] });
    const r = colRow(l.rows, id.id);
    expect(r).toMatchObject({ pk: true, fk: true, tags: [] });
    const s = colRow(l.rows, status.id);
    expect(s).toMatchObject({ pk: false, fk: false, tags: ["UQ", "NN"] });
  });

  it("a PK+FK+tags column is tall enough for its three key lines", () => {
    const c = newColumn({ name: "x", primaryKey: true, unique: true });
    const l = layoutTable(newTable({ items: [c] }), { ...opts, fkColumnIds: [c.id] });
    expect(colRow(l.rows, c.id).height).toBeGreaterThanOrEqual(3 * 14 + 16);
  });

  it("inline mode: description and enum pills sit under the name (no desc/enum columns)", () => {
    const l = layoutTable(mk(true), opts);
    expect(l.cols.desc).toBe(0);
    expect(l.cols.enum).toBe(0);
    const r = colRow(l.rows, status.id);
    expect(r.descLines.length).toBeGreaterThan(1);
    expect(r.enumLines.flat()).toEqual(["draft", "paid", "shipped"]);
    expect(r.height).toBeGreaterThan(50);
    expect(r.height % 10).toBe(0);
    expect(sum(l.cols)).toBe(l.width);
  });

  it("column mode (detail dialog): description and enum values are separate columns", () => {
    const l = layoutTable(mk(true), { ...opts, descriptionStyle: "column" });
    expect(l.cols.desc).toBeGreaterThan(0);
    expect(l.cols.enum).toBeGreaterThan(0);
    expect(sum(l.cols)).toBe(l.width);
    expect(l.width % 10).toBe(0);
    expect(colRow(l.rows, status.id).enumLines.flat()).toEqual(["draft", "paid", "shipped"]);
  });

  it("auto width gets wider for a longer name; fixed width is honored", () => {
    const a = layoutTable(mk(true), opts).width;
    const t = mk(true);
    (t.items[0] as ReturnType<typeof newColumn>).name = "a_really_really_long_column_name_here";
    expect(layoutTable(t, opts).width).toBeGreaterThan(a);
    const f = layoutTable(mk(false, 300), opts);
    expect(f.width).toBe(300);
    expect(sum(f.cols)).toBe(300);
  });

  it("anchors stay on the grid and inside their row", () => {
    const l = layoutTable(mk(true), opts);
    for (const r of l.rows) {
      if (r.type !== "column") continue;
      const y = l.anchorY[r.id];
      expect(y % 10).toBe(0);
      expect(y).toBeGreaterThanOrEqual(r.top);
      expect(y).toBeLessThanOrEqual(r.top + r.height);
    }
  });

  it("hides attributes (tags, enum) when turned off, but keeps PK/FK", () => {
    const l = layoutTable(mk(true), { ...opts, showAttributes: false, showDescriptions: false, fkColumnIds: [id.id] });
    const s = colRow(l.rows, status.id);
    expect(s.tags).toEqual([]);
    expect(s.enumLines).toEqual([]);
    expect(s.descLines).toEqual([]);
    expect(colRow(l.rows, id.id)).toMatchObject({ pk: true, fk: true });
  });

  it("details column only in detail mode", () => {
    const c = newColumn({ name: "a", defaultValue: "0", check: "a > 0" });
    const t = newTable({ items: [c] });
    expect(layoutTable(t, { ...opts, descriptionStyle: "column" }).cols.details).toBe(0);
    const l = layoutTable(t, { ...opts, descriptionStyle: "column", detail: true });
    expect(l.cols.details).toBeGreaterThan(0);
    expect(colRow(l.rows, c.id).detailLines.join(" ")).toContain("default 0");
  });

  it("collapsedIds collapses a group even in expandAll mode", () => {
    const g = newGroup({ name: "G", items: [newColumn({ name: "a" }), newColumn({ name: "b" })] });
    const t = newTable({ items: [g] });
    const open = layoutTable(t, { ...opts, expandAll: true, collapsedIds: [] });
    const closed = layoutTable(t, { ...opts, expandAll: true, collapsedIds: [g.id] });
    expect(open.rows.filter((r) => r.type === "column")).toHaveLength(2);
    expect(closed.rows.filter((r) => r.type === "column")).toHaveLength(0);
    expect(closed.height).toBeLessThan(open.height);
  });
});

describe("logical view: mandatory column properties", () => {
  const mk = () => {
    const pk = newColumn({ name: "pk", primaryKey: true, logicalErd: false });
    const fk = newColumn({ name: "fk", logicalErd: false });
    const nn = newColumn({ name: "nn", notNull: true, logicalErd: false });
    const uq = newColumn({ name: "uq", unique: true, logicalErd: false });
    const ai = newColumn({ name: "ai", autoIncrement: true, logicalErd: false });
    const plain = newColumn({ name: "plain", logicalErd: false });
    const on = newColumn({ name: "on", logicalErd: true });
    const g = newGroup({ name: "G", items: [plain, nn] });
    return { pk, fk, nn, uq, ai, plain, on, t: newTable({ items: [pk, fk, uq, ai, on, g] }) };
  };
  const ids = (l: ReturnType<typeof layoutTable>) => l.rows.filter((r) => r.type === "column").map((r) => r.id);
  const base = { ...DEFAULT_SETTINGS, viewMode: "logical" as const };

  it("default (PK + FK): they show even though their own logical flag is off", () => {
    const { pk, fk, on, t } = mk();
    const l = layoutTable(t, { ...base, fkColumnIds: [fk.id] });
    expect(ids(l)).toEqual([pk.id, fk.id, on.id]);
  });

  it("any combination: NN, UQ, AI can be made mandatory too (also inside groups)", () => {
    const { pk, fk, nn, uq, ai, on, t } = mk();
    const l = layoutTable(t, { ...base, fkColumnIds: [fk.id], logicalMandatory: ["pk", "fk", "nn", "uq", "ai"] });
    expect(ids(l)).toEqual([pk.id, fk.id, uq.id, ai.id, on.id, nn.id]);
    expect(l.rows.some((r) => r.type === "group")).toBe(false); // logical view always hides groups: nn (in the group) is shown flat
  });

  it("with nothing mandatory only columns flagged logical show (and an all-hidden group disappears)", () => {
    const { on, t } = mk();
    const l = layoutTable(t, { ...base, logicalMandatory: [] });
    expect(ids(l)).toEqual([on.id]);
    expect(l.rows.some((r) => r.type === "group")).toBe(false);
  });

  it("full view is unaffected", () => {
    const { t } = mk();
    expect(ids(layoutTable(t, { ...DEFAULT_SETTINGS, viewMode: "full" }))).toHaveLength(7);
  });
});

import { normalizeDesignData } from "./factory";
import { normalizeViewOptions } from "./viewOptions";
describe("logicalMandatory setting (application-wide)", () => {
  it("defaults to PK + FK, keeps valid saved values, drops junk", () => {
    expect(normalizeViewOptions({}).logicalMandatory).toEqual(["pk", "fk"]);
    expect(normalizeViewOptions({ logicalMandatory: ["nn", "bogus", "nn", "ai"] }).logicalMandatory).toEqual(["nn", "ai"]);
    expect(normalizeViewOptions({ logicalMandatory: [] }).logicalMandatory).toEqual([]);
  });
  it("is never part of a design: a legacy settings block is dropped", () => {
    expect("settings" in normalizeDesignData({ settings: { logicalMandatory: ["nn"] } } as never)).toBe(false);
  });
});

describe("hideGroups: columns shown as if column groups did not exist", () => {
  const a = newColumn({ name: "a" }), b = newColumn({ name: "b" }), c = newColumn({ name: "c" }), d = newColumn({ name: "d", logicalErd: false });
  const g = newGroup({ name: "G", collapsed: true, items: [b, c, d] });
  const t = newTable({ items: [a, g] });
  const ids = (l: ReturnType<typeof layoutTable>, type: string) => l.rows.filter((r) => r.type === type).map((r) => r.id);

  it("no group rows; every column appears in order, even if the group is collapsed", () => {
    const l = layoutTable(t, { ...opts, hideGroups: true });
    expect(ids(l, "group")).toEqual([]);
    expect(ids(l, "column")).toEqual([a.id, b.id, c.id, d.id]);
    expect(l.rows.filter((r) => r.type === "column").every((r) => (r as { groupId?: string }).groupId === undefined)).toBe(true);
    // collapsed groups normally hide their columns
    expect(ids(layoutTable(t, opts), "column")).toEqual([a.id]);
  });

  it("still honours the logical view per column", () => {
    const l = layoutTable(t, { ...opts, hideGroups: true, viewMode: "logical", logicalMandatory: [] });
    expect(ids(l, "column")).toEqual([a.id, b.id, c.id]); // d is not logical
  });

  it("the detail dialog (expandAll) keeps its groups", () => {
    expect(ids(layoutTable(t, { ...opts, hideGroups: true, expandAll: true }), "group")).toEqual([g.id]);
  });
});

describe("logical view automatically hides column groups", () => {
  const a = newColumn({ name: "a", logicalErd: true });
  const b = newColumn({ name: "b", logicalErd: true });
  const c = newColumn({ name: "c", logicalErd: true });
  const g = newGroup({ name: "G", items: [b, c] }); // expanded group
  const t = newTable({ items: [a, g] });
  const kinds = (l: ReturnType<typeof layoutTable>) => l.rows.map((r) => r.type);

  it("full view shows the group; logical view shows the same columns flat, with no group rows", () => {
    expect(kinds(layoutTable(t, { ...DEFAULT_SETTINGS, viewMode: "full" }))).toEqual(["column", "group", "column", "column"]);
    const logical = layoutTable(t, { ...DEFAULT_SETTINGS, viewMode: "logical" });
    expect(kinds(logical)).toEqual(["column", "column", "column"]);
    expect(logical.rows.map((r) => r.id)).toEqual([a.id, b.id, c.id]);
  });

  it("a collapsed group does not hide its columns in logical view", () => {
    g.collapsed = true;
    expect(layoutTable(t, { ...DEFAULT_SETTINGS, viewMode: "logical" }).rows.map((r) => r.id)).toEqual([a.id, b.id, c.id]);
    expect(layoutTable(t, { ...DEFAULT_SETTINGS, viewMode: "full" }).rows.map((r) => r.id)).toEqual([a.id, g.id]);
    g.collapsed = false;
  });

  it("the detail dialog (expandAll) still shows groups in logical view", () => {
    expect(kinds(layoutTable(t, { ...DEFAULT_SETTINGS, viewMode: "logical", expandAll: true }))).toContain("group");
  });
});

describe("nested column groups", () => {
  const [a, b, c, d] = ["a", "b", "c", "d"].map((name) => newColumn({ name }));
  const inner = newGroup({ name: "Inner", items: [b, c] });
  const outer = newGroup({ name: "Outer", items: [a, inner] });
  const t = newTable({ items: [outer, d] });
  const full = { ...DEFAULT_SETTINGS, viewMode: "full" as const };
  const rowOf = (l: ReturnType<typeof layoutTable>, id: string) => l.rows.find((r) => r.id === id) as Extract<LayoutRow, { type: "group" | "column" }>;

  it("rows carry their depth and enclosing group; counts include sub-groups", () => {
    const l = layoutTable(t, full);
    expect(l.rows.map((r) => r.id)).toEqual([outer.id, a.id, inner.id, b.id, c.id, d.id]);
    expect(rowOf(l, outer.id)).toMatchObject({ depth: 0, hiddenCount: 3 });
    expect(rowOf(l, inner.id)).toMatchObject({ depth: 1, parentId: outer.id, hiddenCount: 2 });
    expect(rowOf(l, a.id)).toMatchObject({ depth: 1, groupId: outer.id });
    expect(rowOf(l, b.id)).toMatchObject({ depth: 2, groupId: inner.id });
    expect(rowOf(l, d.id)).toMatchObject({ depth: 0 });
  });

  it("a collapsed sub-group hides its columns, which attach to its header", () => {
    const l = layoutTable(t, { ...full, expandAll: true, collapsedIds: [inner.id] });
    expect(l.rows.map((r) => r.id)).toEqual([outer.id, a.id, inner.id, d.id]);
    expect(l.anchorY[b.id]).toBe(l.anchorY[inner.id] ?? l.anchorY[c.id]);
    const ih = rowOf(l, inner.id);
    expect(l.anchorY[b.id]).toBeGreaterThanOrEqual(ih.top);
    expect(l.anchorY[b.id]).toBeLessThan(ih.top + ih.height);
  });

  it("hide groups / logical view flatten every level", () => {
    const l = layoutTable(t, { ...full, hideGroups: true });
    expect(l.rows.map((r) => r.id)).toEqual([a.id, b.id, c.id, d.id]);
    expect(l.rows.every((r) => r.type !== "column" || r.depth === 0)).toBe(true);
  });

  it("indent: the name cell grows by the indent of the deepest shown column", () => {
    // Long names, so the table is wider than its minimum (whose spare room would also go to the name cell).
    const deep = newColumn({ name: "a_rather_long_column_name_deep_down" });
    const tt = newTable({ items: [newGroup({ items: [newGroup({ items: [deep] })] }), newColumn({ name: "a_rather_long_column_name_on_top" })] });
    const base = layoutTable(tt, { ...full, expandAll: true });
    const ind = layoutTable(tt, { ...full, expandAll: true, indent: 14 });
    expect(ind.cols.name - base.cols.name).toBeGreaterThanOrEqual(2 * 14 - 10); // rounded to the grid
    expect(Object.values(ind.cols).reduce((s, v) => s + v, 0)).toBe(ind.width);
  });
});

describe("diagram (grid) layout: everything is a whole number of canvas squares", () => {
  const g = { ...DEFAULT_SETTINGS, viewMode: "full" as const, showDescriptions: true, showAttributes: true, grid: true };
  const S = SQUARE;
  const parts = (rows: LayoutRow[]) => rows.map((r) => `${r.type}:${r.height / S}`);

  it("header, short description, columns, groups: one square each when the content fits, more when it does not", () => {
    const plain = newColumn({ name: "id", dataType: "INTEGER", primaryKey: true, notNull: true, unique: true });
    const short = newColumn({ name: "email", dataType: "VARCHAR(255)", description: "Login email" });
    const long = newColumn({ name: "notes", dataType: "TEXT", description: "A long description that cannot fit on one line of a table this narrow, so it wraps" });
    const grp = newGroup({ name: "Contact", items: [short] });
    const t = newTable({ name: "users", shortDescription: "Customers", autoWidth: false, width: 240, items: [plain, grp, long] });
    const L = layoutTable(t, g);
    expect(L.grid).toBe(true);
    expect(L.headerHeight).toBe(S);
    expect(parts(L.rows)).toEqual(["tabledesc:1", "column:1", "group:1", "column:1", "column:2"]);
    for (const r of L.rows) expect(r.top % S).toBe(0);
    expect(L.height % S).toBe(0);
    // PK + UQ in one line: the key cell does not stack, so the row stays one square.
    expect(colRow(L.rows, plain.id).height).toBe(S);
    // Lines attach in the middle of a row's first square.
    expect(L.anchorY[short.id] % S).toBe(S / 2);
  });

  it("a long name in a narrow fixed-width table wraps: the header takes as many squares as its lines need", () => {
    const t = newTable({ name: "customer_account_relationship_history_archive", autoWidth: false, width: 160, items: [newColumn({ name: "id" })] });
    const L = layoutTable(t, g);
    expect(L.headerLines.length).toBeGreaterThan(1);
    expect(L.headerHeight).toBe(Math.ceil((L.headerLines.length * HEADER_LINE_H + 12) / S) * S);
    expect(L.headerHeight).toBeGreaterThan(S);
    expect(L.rows[0].top).toBe(L.headerHeight);
  });

  it("only the diagram: the detail view and plain layoutTable keep their sizes", () => {
    const t = newTable({ name: "users", items: [newColumn({ name: "id" })] });
    const data = { tableGroups: [], tables: [t], relationships: [], regions: [], scenarios: [], scenarioItems: [] };
    expect(tableLayout(data, t).grid).toBe(true);
    expect(tableLayout(data, t, { detail: true, descriptionStyle: "column", expandAll: true }).grid).toBe(false);
    expect(layoutTable(t, opts).rows[0].height).toBe(30);
  });
});
