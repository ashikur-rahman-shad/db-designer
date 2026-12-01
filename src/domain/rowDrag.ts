import type { LayoutRow, TableLayout } from "./layout";
import { itemColumns, itemGroups } from "./model";
import type { TableItem } from "./types";

/** What is being dragged in the table view: a column or a column group (groups may go into other groups). */
export type RowDrag = { type: "column" | "group"; id: string };

/**
 * Where a dragged row would land: `container` (a group id, or null for the table root) and `before` (the item it
 * is inserted before, null = at the end), i.e. the arguments of the store's `moveNode`. For drawing: `y` of the
 * insertion line (card coordinates), its nesting level (`indent`: 0 = table level, 1 = in a table-level group, ...),
 * or `intoId` when it drops onto a collapsed / empty group header instead (highlighted as a whole).
 */
export interface DropPlan {
  container: string | null;
  before: string | null;
  y: number;
  indent: number;
  intoId?: string;
}

type Rows = Extract<LayoutRow, { type: "column" | "group" }>;

/** The item after `id` in its container, skipping `skip` (null = it is the last one). */
function nextIn(list: { id: string }[], id: string, skip: string): string | null {
  const rest = list.slice(list.findIndex((x) => x.id === id) + 1).filter((x) => x.id !== skip);
  return rest[0]?.id ?? null;
}

/** The items of container `id` (null = the table level). */
function listOf(items: TableItem[], id: string | null): TableItem[] {
  return id === null ? items : itemGroups(items).find((g) => g.id === id)?.items ?? [];
}

/** Current container and next sibling of `id`, to recognise a drop that changes nothing. */
function placeOf(items: TableItem[], id: string, container: string | null = null): { container: string | null; before: string | null } | null {
  if (items.some((i) => i.id === id)) return { container, before: nextIn(items, id, id) };
  for (const g of items) {
    if (g.kind !== "group") continue;
    const r = placeOf(g.items, id, g.id);
    if (r) return r;
  }
  return null;
}

/** Ids of the rows that move with `drag`: the row itself and, for a group, everything in it. */
export function draggedIds(items: TableItem[], drag: RowDrag): Set<string> {
  const g = drag.type === "group" ? itemGroups(items).find((x) => x.id === drag.id) : undefined;
  return new Set(g ? [g.id, ...itemColumns(g.items).map((c) => c.id), ...itemGroups(g.items).map((x) => x.id)] : [drag.id]);
}

/**
 * The drop position for pointer height `y` (card coordinates) while dragging `drag` over a table drawn with `layout`
 * from `items` (the items it shows). Null when the drop would change nothing (over the dragged rows themselves, or
 * the same place it already has).
 *
 * Columns and groups move alike, anywhere (a group never into itself). The top / bottom half of a column row =
 * before / after it, in its container (so after a group's last column = at the end of that group). A group header:
 * top half = before the group (in the group's own container); bottom half = first in the group, or (collapsed /
 * empty group: middle third) into it, with its bottom third = after the group. Below the last row = the end of the
 * table, outside any group; above the first = its start.
 */
export function dropPlan(items: TableItem[], layout: TableLayout, drag: RowDrag, y: number): DropPlan | null {
  const all = layout.rows.filter((r): r is Rows => r.type === "column" || r.type === "group");
  const moving = draggedIds(items, drag);
  const plan = planDrop(items, all, moving, drag, y);
  if (!plan) return null;
  const cur = placeOf(items, drag.id);
  if (cur && cur.container === plan.container && cur.before === plan.before) return null;
  return plan;
}

function planDrop(items: TableItem[], all: Rows[], moving: Set<string>, drag: RowDrag, y: number): DropPlan | null {
  const rows = all.filter((r) => !moving.has(r.id));
  const roots = items.filter((i) => i.id !== drag.id);
  if (rows.length === 0) return { container: null, before: null, y: all[0]?.top ?? 0, indent: 0 };
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (y < first.top) return { container: null, before: roots[0]?.id ?? null, y: first.top, indent: 0 };
  if (y >= last.top + last.height) return { container: null, before: null, y: last.top + last.height, indent: 0 };

  const mine = all.filter((r) => moving.has(r.id));
  if (mine.length && y >= Math.min(...mine.map((r) => r.top)) && y < Math.max(...mine.map((r) => r.top + r.height))) return null;
  const r = rows.find((x) => y >= x.top && y < x.top + x.height);
  if (!r) return null;
  const f = (y - r.top) / r.height;

  if (r.type === "column") {
    const container = r.groupId ?? null;
    const list = listOf(items, container);
    return f < 0.5
      ? { container, before: r.id, y: r.top, indent: r.depth }
      : { container, before: nextIn(list, r.id, drag.id), y: r.top + r.height, indent: r.depth };
  }

  const g = itemGroups(items).find((i) => i.id === r.id);
  if (!g) return null;
  const parent = r.parentId ?? null;
  // The first item shown right under the header, inside the group.
  const next = rows[rows.indexOf(r) + 1];
  const firstChild = next && (next.type === "column" ? next.groupId : next.parentId) === g.id ? next : undefined;
  const open = !r.collapsed && !!firstChild;
  const before = { container: parent, before: g.id, y: r.top, indent: r.depth };
  if (open) return f < 0.5 ? before : { container: g.id, before: firstChild.id, y: r.top + r.height, indent: r.depth + 1 };
  if (f < 1 / 3) return before;
  if (f < 2 / 3) return { container: g.id, before: null, y: r.top + r.height / 2, indent: r.depth + 1, intoId: g.id };
  return { container: parent, before: nextIn(listOf(items, parent), g.id, drag.id), y: r.top + r.height, indent: r.depth };
}
