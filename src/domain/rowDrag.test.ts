import { describe, expect, it } from "vitest";
import { newColumn, newGroup } from "./factory";
import type { LayoutRow, TableLayout } from "./layout";
import { dropPlan } from "./rowDrag";
import type { TableItem } from "./types";

// Table: a, b, G[g1, g2], c, H[] (empty) — every row 30px high, starting at 40 (below the header).
const a = newColumn({ name: "a" });
const b = newColumn({ name: "b" });
const g1 = newColumn({ name: "g1" });
const g2 = newColumn({ name: "g2" });
const c = newColumn({ name: "c" });
const G = newGroup({ name: "G", items: [g1, g2] });
const H = newGroup({ name: "H", items: [] });
const items: TableItem[] = [a, b, G, c, H];

function layoutOf(collapsed: string[] = []): TableLayout {
  const rows: LayoutRow[] = [];
  let y = 40;
  const col = (id: string, groupId?: string) => {
    rows.push({ type: "column", id, top: y, height: 30, groupId, depth: groupId ? 1 : 0, pk: false, pkLabel: "", fk: false, tags: [], descLines: [], enumLines: [], detailLines: [] });
    y += 30;
  };
  for (const it of items) {
    if (it.kind === "column") { col(it.id); continue; }
    const isC = collapsed.includes(it.id);
    rows.push({ type: "group", id: it.id, top: y, height: 30, collapsed: isC, hiddenCount: it.items.length, descLines: [], depth: 0 });
    y += 30;
    if (!isC) for (const x of it.items) col(x.id, it.id);
  }
  return { width: 300, height: y, headerHeight: 40, headerLines: ["t"], grid: false, rows, anchorY: {}, cols: { key: 30, name: 100, type: 100, desc: 0, enum: 0, details: 70 } };
}
// Row tops: a 40, b 70, G 100, g1 130, g2 160, c 190, H 220 (ends 250).
const L = layoutOf();
const col = (id: string) => ({ type: "column" as const, id });

describe("dropPlan: columns", () => {
  it("top / bottom half of a column = before / after it", () => {
    expect(dropPlan(items, L, col(c.id), 75)).toMatchObject({ container: null, before: b.id, y: 70, indent: 0 });
    expect(dropPlan(items, L, col(c.id), 95)).toMatchObject({ container: null, before: G.id, y: 100 });
  });

  it("into a group: before / after its columns; after the last = end of the group", () => {
    expect(dropPlan(items, L, col(a.id), 135)).toMatchObject({ container: G.id, before: g1.id, indent: 1 });
    expect(dropPlan(items, L, col(a.id), 185)).toMatchObject({ container: G.id, before: null, y: 190, indent: 1 });
  });

  it("group header: top half = before the group, bottom half = first in it", () => {
    expect(dropPlan(items, L, col(c.id), 105)).toMatchObject({ container: null, before: G.id });
    expect(dropPlan(items, L, col(c.id), 125)).toMatchObject({ container: G.id, before: g1.id });
  });

  it("out of a group: onto a top-level column, or below the table", () => {
    expect(dropPlan(items, L, col(g1.id), 45)).toMatchObject({ container: null, before: a.id });
    expect(dropPlan(items, L, col(g1.id), 400)).toMatchObject({ container: null, before: null, y: 250, indent: 0 });
    expect(dropPlan(items, L, col(g1.id), 10)).toMatchObject({ container: null, before: a.id, y: 40 });
  });

  it("an empty or collapsed group header: the middle third drops into it", () => {
    expect(dropPlan(items, L, col(a.id), 235)).toMatchObject({ container: H.id, before: null, intoId: H.id });
    expect(dropPlan(items, L, col(a.id), 245)).toMatchObject({ container: null, before: null });
    const LC = layoutOf([G.id]);
    expect(dropPlan(items, LC, col(a.id), 115)).toMatchObject({ container: G.id, before: null, intoId: G.id });
  });

  it("no change: over itself, or the place it already has", () => {
    expect(dropPlan(items, L, col(b.id), 80)).toBeNull();
    expect(dropPlan(items, L, col(b.id), 65)).toBeNull(); // bottom half of a = before b
    expect(dropPlan(items, L, col(b.id), 105)).toBeNull(); // before G, right after a = where b is
  });
});

describe("dropPlan: groups", () => {
  const grp = (id: string) => ({ type: "group" as const, id });
  it("move like columns: also into other groups", () => {
    expect(dropPlan(items, L, grp(G.id), 45)).toMatchObject({ container: null, before: a.id, y: 40 });
    expect(dropPlan(items, L, grp(H.id), 135)).toMatchObject({ container: G.id, before: g1.id, y: 130, indent: 1 });
    expect(dropPlan(items, L, grp(H.id), 175)).toMatchObject({ container: G.id, before: null, y: 190, indent: 1 });
    expect(dropPlan(items, L, grp(H.id), 125)).toMatchObject({ container: G.id, before: g1.id });
    expect(dropPlan(items, L, grp(G.id), 400)).toMatchObject({ container: null, before: null });
  });
  it("no change over itself or anything inside it", () => {
    expect(dropPlan(items, L, grp(G.id), 105)).toBeNull();
    expect(dropPlan(items, L, grp(G.id), 150)).toBeNull();
    expect(dropPlan(items, L, grp(G.id), 90)).toBeNull(); // bottom half of b = before c, where G already is
  });
});
