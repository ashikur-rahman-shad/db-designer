/**
 * Duplicating parts of a design: fresh ids everywhere, and names that do not clash with what is already there.
 * Pure, so the store's duplicate actions stay thin and the naming rules can be tested on their own.
 */
import { uid } from "./factory";
import { itemColumns } from "./model";
import type { Column, ColumnGroup, TableItem } from "./types";

/**
 * The name a copy gets: `<name>_copy`, then `<name>_copy_2`, `_copy_3`, … until one is free. `taken` answers
 * whether a name is already in use (case-insensitively is the caller's business).
 */
export function copyName(name: string, taken: (candidate: string) => boolean): string {
  const base = `${name}_copy`;
  if (!taken(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`;
    if (!taken(candidate)) return candidate;
  }
}

/**
 * A deep copy of `items` (columns and nested groups) with fresh ids. `idMap` collects old id → new id, so indexes and
 * dummy values can be remapped onto the copy. `renameColumn` gives each copied column a new name — needed when the
 * copy lands in the *same* table (column names must be unique there); leave it out when copying into a new table,
 * where the original names are free.
 */
export function copyItems(
  items: TableItem[],
  idMap: Map<string, string> = new Map(),
  renameColumn?: (column: Column) => string,
): TableItem[] {
  return items.map((item): TableItem => {
    if (item.kind === "group") {
      const g: ColumnGroup = { ...item, id: uid("grp"), items: copyItems(item.items, idMap, renameColumn) };
      idMap.set(item.id, g.id);
      return g;
    }
    const c: Column = { ...item, id: uid("col"), name: renameColumn ? renameColumn(item) : item.name };
    idMap.set(item.id, c.id);
    return c;
  });
}

/**
 * A copied column never keeps the properties that only one column of a table may have: a second primary key would
 * silently turn the key into a composite one, and a second identity column is not valid SQL.
 */
export function asPlainCopy(column: Column): Column {
  return { ...column, primaryKey: false, autoIncrement: false };
}

/** Every column name in `items`, lower-cased, for uniqueness checks. */
export const columnNamesOf = (items: TableItem[]): Set<string> =>
  new Set(itemColumns(items).map((c) => c.name.trim().toLowerCase()));
