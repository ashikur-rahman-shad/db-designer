import { locateScenarioNode, scenarioGroups, scenarioRefIds } from "./model";
import type { ScenarioNode } from "./types";

/**
 * Drag and drop in the Scenarios panel, the same rules as for columns and column groups in the table view
 * (`rowDrag.ts`): scenarios and groups move anywhere, also into and out of groups, and groups into other groups
 * (never into themselves).
 */

/** What is being dragged: a scenario or a scenario group. */
export type ScenarioDrag = { kind: "scenario" | "group"; id: string };

/**
 * One row of the panel as drawn (measured from the DOM): a scenario (with its unfolded steps, if any) or a group's
 * header. `top` / `height` in any coordinate system shared with the pointer `y`; rows are in display order.
 */
export interface ScenarioRow {
  kind: "scenario" | "group";
  id: string;
  top: number;
  height: number;
  /** Nesting level: 0 = top level, 1 = inside a top-level group, ... */
  depth: number;
  /** The group it is directly in (null = top level). */
  parentId: string | null;
  /** Groups only: folded (its contents are not shown). */
  collapsed?: boolean;
}

/**
 * Where a dragged row would land: `container` (a group id, or null for the top level) and `before` (the node it is
 * inserted before, null = at the end) — the arguments of the store's `moveScenarioNode`. For drawing: `y` of the
 * insertion line, its nesting level (`indent`), or `intoId` when it drops onto a folded / empty group header (the
 * header is highlighted as a whole).
 */
export interface ScenarioDropPlan {
  container: string | null;
  before: string | null;
  y: number;
  indent: number;
  intoId?: string;
}

/** The node after `id` in its list, skipping `skip` (null = it is the last one). */
function nextIn(list: ScenarioNode[], id: string, skip: string): string | null {
  const rest = list.slice(list.findIndex((x) => x.id === id) + 1).filter((x) => x.id !== skip);
  return rest[0]?.id ?? null;
}

function listOf(items: ScenarioNode[], id: string | null): ScenarioNode[] {
  return id === null ? items : scenarioGroups(items).find((g) => g.id === id)?.items ?? [];
}

/** Ids of the rows that move with `drag`: the row itself and, for a group, everything in it. */
export function scenarioDraggedIds(items: ScenarioNode[], drag: ScenarioDrag): Set<string> {
  const g = drag.kind === "group" ? scenarioGroups(items).find((x) => x.id === drag.id) : undefined;
  return new Set(g ? [g.id, ...scenarioRefIds(g.items), ...scenarioGroups(g.items).map((x) => x.id)] : [drag.id]);
}

/**
 * The drop position for pointer height `y` while dragging `drag` over `rows`. Null when the drop would change
 * nothing (over the dragged rows themselves, or the place it already has).
 *
 * The top / bottom half of a scenario row = before / after it, in its group. A group header: top half = before the
 * group; bottom half = first in the group — or, for a folded / empty group, its middle third = into it (at the end)
 * and its bottom third = after the group. Above the first row = the start of the top level; below the last = its end,
 * outside any group.
 */
export function scenarioDropPlan(items: ScenarioNode[], all: ScenarioRow[], drag: ScenarioDrag, y: number): ScenarioDropPlan | null {
  const moving = scenarioDraggedIds(items, drag);
  const plan = planDrop(items, all, moving, drag, y);
  if (!plan) return null;
  const at = locateScenarioNode(items, drag.id);
  if (at && (at.parent?.id ?? null) === plan.container && nextIn(at.list, drag.id, drag.id) === plan.before) return null;
  return plan;
}

function planDrop(items: ScenarioNode[], all: ScenarioRow[], moving: Set<string>, drag: ScenarioDrag, y: number): ScenarioDropPlan | null {
  const rows = all.filter((r) => !moving.has(r.id));
  const roots = items.filter((i) => i.id !== drag.id);
  if (rows.length === 0) return { container: null, before: null, y: all[0]?.top ?? 0, indent: 0 };
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (y < first.top) return { container: null, before: roots[0]?.id ?? null, y: first.top, indent: 0 };
  if (y >= last.top + last.height) return { container: null, before: null, y: last.top + last.height, indent: 0 };

  const mine = all.filter((r) => moving.has(r.id));
  if (mine.length && y >= Math.min(...mine.map((r) => r.top)) && y < Math.max(...mine.map((r) => r.top + r.height))) return null;
  // Between two rows (the gap of the list's spacing) counts as the next row's top.
  const r = rows.find((x) => y < x.top + x.height);
  if (!r) return null;
  const f = Math.max(0, (y - r.top) / r.height);

  if (r.kind === "scenario") {
    const list = listOf(items, r.parentId);
    return f < 0.5
      ? { container: r.parentId, before: r.id, y: r.top, indent: r.depth }
      : { container: r.parentId, before: nextIn(list, r.id, drag.id), y: r.top + r.height, indent: r.depth };
  }

  const g = scenarioGroups(items).find((i) => i.id === r.id);
  if (!g) return null;
  // The first row shown right under the header, inside the group.
  const next = rows[rows.indexOf(r) + 1];
  const firstChild = next && next.parentId === g.id ? next : undefined;
  const open = !r.collapsed && !!firstChild;
  const before = { container: r.parentId, before: g.id, y: r.top, indent: r.depth };
  if (open) return f < 0.5 ? before : { container: g.id, before: firstChild.id, y: r.top + r.height, indent: r.depth + 1 };
  if (f < 1 / 3) return before;
  if (f < 2 / 3) return { container: g.id, before: null, y: r.top + r.height / 2, indent: r.depth + 1, intoId: g.id };
  return { container: r.parentId, before: nextIn(listOf(items, r.parentId), g.id, drag.id), y: r.top + r.height, indent: r.depth };
}
