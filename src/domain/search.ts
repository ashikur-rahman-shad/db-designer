import { tableLayout, type LayoutOptions, type TableLayout } from "./layout";
import { allColumns, allGroups } from "./model";
import type { Column, ColumnGroup, DesignData, DesignSettings, TableItem, TableModel } from "./types";

/** The text to look for: trimmed and lower-cased ("" = no search). */
export const normalizeQuery = (s: string) => s.trim().toLowerCase();

const has = (v: string, q: string) => v.toLowerCase().includes(q);

/** A column matches by name, description, enum values or default value. */
export const columnMatches = (c: Column, q: string) => has(c.name, q) || has(c.description, q) || has(c.enumValues, q) || has(c.defaultValue, q);
export const groupMatches = (g: ColumnGroup, q: string) => has(g.name, q) || has(g.description, q);
/** A relationship line matches by its label text. */
export const labelMatches = (label: string, q: string) => has(label, q);
export const tableNameMatches = (t: TableModel, q: string) => has(t.name, q) || has(t.shortDescription ?? "", q) || has(t.description, q);

/** A table matches when its name / description or any of its columns / groups does. */
export function tableMatches(t: TableModel, q: string): boolean {
  if (!q) return true;
  return tableNameMatches(t, q) || allColumns(t).some((c) => columnMatches(c, q)) || allGroups(t).some((g) => groupMatches(g, q));
}

/**
 * Layout changes that reveal a table's matches on the canvas: a match that the logical view / "hide groups" leaves out
 * is shown anyway (other hidden columns stay hidden), and collapsed groups that contain a match (at any depth) are opened.
 */
function revealOptions(table: TableModel, q: string): Partial<LayoutOptions> | null {
  const colIds = new Set<string>();
  const groupIds = new Set<string>();
  const openGroups = new Set<string>();
  const walk = (items: TableItem[], path: string[]) => {
    for (const i of items) {
      const hit = i.kind === "column" ? columnMatches(i, q) : groupMatches(i, q);
      if (hit) {
        (i.kind === "column" ? colIds : groupIds).add(i.id);
        for (const id of path) openGroups.add(id);
      }
      if (i.kind === "group") walk(i.items, [...path, i.id]);
    }
  };
  walk(table.items, []);
  if (colIds.size === 0 && groupIds.size === 0) return null;
  const collapsedIds = allGroups(table).filter((g) => g.collapsed && !openGroups.has(g.id)).map((g) => g.id);
  return { revealIds: [...colIds, ...groupIds], collapsedIds };
}

/** `tableLayout`, with the matches of the search `q` (already normalized) revealed. */
export function searchedLayout(data: DesignData, table: TableModel, q: string, settings?: DesignSettings): TableLayout {
  const extra = q ? revealOptions(table, q) : null;
  return tableLayout(data, table, extra ?? {}, settings);
}
