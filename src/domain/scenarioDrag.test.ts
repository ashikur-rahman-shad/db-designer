import { describe, expect, it } from "vitest";
import { scenarioDropPlan, type ScenarioRow } from "./scenarioDrag";
import type { ScenarioNode } from "./types";

const g = (id: string, items: ScenarioNode[]): ScenarioNode => ({ kind: "group", id, name: id, description: "", items });
const s = (id: string): ScenarioNode => ({ kind: "scenario", id });

// s1 · G (open: a, b) · H (folded: c) · s2 — every row 20px high, no gaps.
const items = [s("s1"), g("G", [s("a"), s("b")]), g("H", [s("c")]), s("s2")];
const row = (kind: ScenarioRow["kind"], id: string, i: number, depth: number, parentId: string | null, collapsed = false): ScenarioRow =>
  ({ kind, id, top: i * 20, height: 20, depth, parentId, collapsed });
const rows: ScenarioRow[] = [
  row("scenario", "s1", 0, 0, null),
  row("group", "G", 1, 0, null),
  row("scenario", "a", 2, 1, "G"),
  row("scenario", "b", 3, 1, "G"),
  row("group", "H", 4, 0, null, true),
  row("scenario", "s2", 5, 0, null),
];
const drop = (id: string, kind: "scenario" | "group", y: number) => {
  const p = scenarioDropPlan(items, rows, { kind, id }, y);
  return p && { container: p.container, before: p.before, into: p.intoId ?? null };
};

describe("scenario drag and drop (same rules as columns / column groups)", () => {
  it("scenarios: before / after a row, into a group, out of a group", () => {
    expect(drop("s2", "scenario", 42)).toEqual({ container: "G", before: "a", into: null }); // top half of a
    expect(drop("s2", "scenario", 75)).toEqual({ container: "G", before: null, into: null }); // bottom half of b = end of G
    expect(drop("s2", "scenario", 30)).toEqual({ container: "G", before: "a", into: null }); // bottom half of open G = first in it
    expect(drop("a", "scenario", 5)).toEqual({ container: null, before: "s1", into: null }); // out, to the top level
    expect(drop("s1", "scenario", 90)).toEqual({ container: "H", before: null, into: "H" }); // middle of folded H = into it
    expect(drop("s1", "scenario", 98)).toEqual({ container: null, before: "s2", into: null }); // bottom of folded H = after it
    expect(drop("a", "scenario", 500)).toEqual({ container: null, before: null, into: null }); // below everything = end, outside groups
  });

  it("no plan when nothing would change, or over the dragged rows", () => {
    expect(drop("a", "scenario", 45)).toBeNull(); // over itself
    expect(drop("a", "scenario", 65)).toBeNull(); // before b = where it already is
    expect(drop("G", "group", 50)).toBeNull(); // over its own contents
  });

  it("groups move like scenarios, into other groups too", () => {
    expect(drop("H", "group", 42)).toEqual({ container: "G", before: "a", into: null });
    expect(drop("G", "group", 110)).toEqual({ container: null, before: null, into: null });
    expect(drop("G", "group", 90)).toEqual({ container: "H", before: null, into: "H" });
  });
});
