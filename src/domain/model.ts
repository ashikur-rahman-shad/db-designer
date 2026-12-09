import type { Column, ColumnGroup, DesignData, DummyRow, Relationship, ScenarioGroup, ScenarioNode, TableIndex, TableItem, TableModel } from "./types";

/** Every column of `items`, nested groups included, in display order. */
export function itemColumns(items: TableItem[]): Column[] {
  return items.flatMap((it) => (it.kind === "group" ? itemColumns(it.items) : [it]));
}

/** Every group of `items`, nested groups included, in display order (a group comes before its sub-groups). */
export function itemGroups(items: TableItem[]): ColumnGroup[] {
  return items.flatMap((it) => (it.kind === "group" ? [it, ...itemGroups(it.items)] : []));
}

export function allColumns(table: TableModel): Column[] {
  return itemColumns(table.items);
}

export function allGroups(table: TableModel): ColumnGroup[] {
  return itemGroups(table.items);
}

export function findGroup(table: TableModel | undefined, groupId: string): ColumnGroup | undefined {
  return table ? allGroups(table).find((g) => g.id === groupId) : undefined;
}

/** Where item `id` (column or group) sits: the list holding it, its index there and its group (null = table level). */
export function locateItem(table: TableModel, id: string): { list: TableItem[]; index: number; parent: ColumnGroup | null } | null {
  const walk = (list: TableItem[], parent: ColumnGroup | null): ReturnType<typeof locateItem> => {
    const index = list.findIndex((i) => i.id === id);
    if (index >= 0) return { list, index, parent };
    for (const it of list) if (it.kind === "group") { const r = walk(it.items, it); if (r) return r; }
    return null;
  };
  return walk(table.items, null);
}

/** The groups enclosing item `id`, outermost first ([] for a table-level item or an unknown id). */
export function groupPath(table: TableModel, id: string): ColumnGroup[] {
  const walk = (list: TableItem[], path: ColumnGroup[]): ColumnGroup[] | null => {
    for (const it of list) {
      if (it.id === id) return path;
      if (it.kind === "group") { const r = walk(it.items, [...path, it]); if (r) return r; }
    }
    return null;
  };
  return walk(table.items, []) ?? [];
}

/**
 * Every group of the table for a picker, in display order, named by its path ("address › billing").
 * `excludeId`: leave out that group and its sub-groups (where a group cannot be moved to).
 */
export function groupChoices(table: TableModel, excludeId?: string): { id: string; name: string; depth: number }[] {
  const out: { id: string; name: string; depth: number }[] = [];
  const walk = (items: TableItem[], path: string[]) => {
    for (const it of items) {
      if (it.kind !== "group" || it.id === excludeId) continue;
      const names = [...path, it.name || "(unnamed)"];
      out.push({ id: it.id, name: names.join(" › "), depth: path.length });
      walk(it.items, names);
    }
  };
  walk(table.items, []);
  return out;
}

/** True when item `id` is in the table (at any depth). */
export function hasItem(table: TableModel, id: string): boolean {
  return locateItem(table, id) !== null;
}

/** Removes item `id` (column or group, with its content) from wherever it is; returns it. */
export function detachItem(table: TableModel, id: string): TableItem | undefined {
  const at = locateItem(table, id);
  return at ? at.list.splice(at.index, 1)[0] : undefined;
}

export function findColumn(table: TableModel | undefined, columnId: string): Column | undefined {
  return table ? allColumns(table).find((c) => c.id === columnId) : undefined;
}

/** Drop dummy-data values of columns that no longer exist. */
export function pruneDummyValues(table: TableModel): void {
  const ids = new Set(allColumns(table).map((c) => c.id));
  for (const r of table.dummyRows ?? []) for (const k of Object.keys(r.values)) if (!ids.has(k)) delete r.values[k];
}

/** Every transaction number used by the dummy data of the design, ascending. */
export function transactionNumbers(data: DesignData): number[] {
  const set = new Set<number>();
  for (const t of data.tables) for (const r of t.dummyRows ?? []) if (r.txNo !== null) set.add(r.txNo);
  return [...set].sort((a, b) => a - b);
}

/** The dummy rows of one transaction across all tables, ordered by sub-transaction number. */
export function transactionRows(data: DesignData, txNo: number): { table: TableModel; row: DummyRow }[] {
  const out = data.tables.flatMap((table) => (table.dummyRows ?? []).filter((r) => r.txNo === txNo).map((row) => ({ table, row })));
  return out.sort((a, b) => (a.row.subTxNo ?? Infinity) - (b.row.subTxNo ?? Infinity));
}

/** Ids of the tables that hold at least one dummy row of the given transactions (the tables a scenario touches). */
export function scenarioTableIds(data: DesignData, transactionNos: number[]): Set<string> {
  const nos = new Set(transactionNos);
  return new Set(data.tables.filter((t) => (t.dummyRows ?? []).some((r) => r.txNo !== null && nos.has(r.txNo))).map((t) => t.id));
}

/** Every scenario group in `items`, at any depth (depth-first, in display order). */
export function scenarioGroups(items: ScenarioNode[]): ScenarioGroup[] {
  return items.flatMap((n) => (n.kind === "group" ? [n, ...scenarioGroups(n.items)] : []));
}

/** Ids of every scenario referenced in `items`, at any depth, in display order. */
export function scenarioRefIds(items: ScenarioNode[]): string[] {
  return items.flatMap((n) => (n.kind === "group" ? scenarioRefIds(n.items) : [n.id]));
}

export function findScenarioGroup(data: DesignData, id: string): ScenarioGroup | undefined {
  return scenarioGroups(data.scenarioItems ?? []).find((g) => g.id === id);
}

/** Where a node (scenario ref or group) of the scenario tree is: its list, index there, and the group holding it (null = top level). */
export function locateScenarioNode(items: ScenarioNode[], id: string, parent: ScenarioGroup | null = null): { list: ScenarioNode[]; index: number; parent: ScenarioGroup | null } | null {
  const index = items.findIndex((n) => n.id === id);
  if (index >= 0) return { list: items, index, parent };
  for (const n of items) {
    if (n.kind !== "group") continue;
    const r = locateScenarioNode(n.items, id, n);
    if (r) return r;
  }
  return null;
}

/** Removes a node from the scenario tree and returns it (undefined if it is not there). */
export function detachScenarioNode(items: ScenarioNode[], id: string): ScenarioNode | undefined {
  const at = locateScenarioNode(items, id);
  return at ? at.list.splice(at.index, 1)[0] : undefined;
}

/** The group a scenario (or group) is directly in, or null at the top level / when it is not in the tree. */
export function scenarioParentGroup(data: DesignData, id: string): ScenarioGroup | null {
  return locateScenarioNode(data.scenarioItems ?? [], id)?.parent ?? null;
}

/** A node's enclosing groups, outermost first, plus the node itself when it is a group. */
export function scenarioGroupPath(data: DesignData, id: string): ScenarioGroup[] {
  const walk = (items: ScenarioNode[], path: ScenarioGroup[]): ScenarioGroup[] | null => {
    for (const n of items) {
      if (n.id === id) return n.kind === "group" ? [...path, n] : path;
      if (n.kind === "group") {
        const r = walk(n.items, [...path, n]);
        if (r) return r;
      }
    }
    return null;
  };
  return walk(data.scenarioItems ?? [], []) ?? [];
}

/** The scenario groups depth-first (each group followed by its sub-groups), with their nesting depth (0 = top level). */
export function scenarioGroupTree(data: DesignData): { group: ScenarioGroup; depth: number }[] {
  const out: { group: ScenarioGroup; depth: number }[] = [];
  const walk = (items: ScenarioNode[], depth: number) => {
    for (const n of items) if (n.kind === "group") { out.push({ group: n, depth }); walk(n.items, depth + 1); }
  };
  walk(data.scenarioItems ?? [], 0);
  return out;
}

/** The transaction nos of every scenario in a group, sub-groups included (sorted, no duplicates). */
export function scenarioGroupTxNos(data: DesignData, groupId: string): number[] {
  const g = findScenarioGroup(data, groupId);
  const ids = new Set(g ? scenarioRefIds(g.items) : []);
  const nos = (data.scenarios ?? []).filter((s) => ids.has(s.id)).flatMap((s) => s.transactionNos);
  return [...new Set(nos)].sort((a, b) => a - b);
}

/** One run of consecutive scenario steps in the same table. */
export interface ScenarioBlock {
  table: TableModel;
  rows: DummyRow[];
}

/**
 * The dummy rows of a scenario's transactions in the order they happen (transaction no, then sub-transaction no),
 * cut into blocks of consecutive rows of the same table: T1 in A, T2 in A, T3 in B, T4 in A gives A (T1, T2), B (T3),
 * A (T4). A table therefore appears again whenever the story comes back to it. Rows without a sub-transaction no
 * come last within their transaction.
 */
export function scenarioBlocks(data: DesignData, transactionNos: number[]): ScenarioBlock[] {
  const nos = new Set(transactionNos);
  const steps = data.tables
    .flatMap((table) => (table.dummyRows ?? []).filter((r) => r.txNo !== null && nos.has(r.txNo)).map((row) => ({ table, row })))
    .sort((a, b) => a.row.txNo! - b.row.txNo! || (a.row.subTxNo ?? Infinity) - (b.row.subTxNo ?? Infinity));
  const blocks: ScenarioBlock[] = [];
  for (const { table, row } of steps) {
    const last = blocks.at(-1);
    if (last && last.table.id === table.id) last.rows.push(row);
    else blocks.push({ table, rows: [row] });
  }
  return blocks;
}

/**
 * Ids of dummy rows whose (transaction no, sub-transaction no) pair is used by another row anywhere in the design:
 * one step of a transaction is one row.
 */
/** Step order: transaction no, then sub-transaction no (rows without numbers last). */
const stepOrder = (a: DummyRow, b: DummyRow) =>
  (a.txNo ?? Infinity) - (b.txNo ?? Infinity) || (a.subTxNo ?? Infinity) - (b.subTxNo ?? Infinity);

/** Strips SQL quoting from an identifier (`"x"`, `` `x` ``, `[x]`) and a table prefix (`t.x`). */
const bareIdent = (s: string) => {
  const last = s.trim().split(".").at(-1)!.trim();
  return /^(["`[]).*(["`\]])$/.test(last) ? last.slice(1, -1) : last;
};

/**
 * Reads a dummy row's `where` as column = value pairs: `id = 100`, `t.code = 'A' AND "kind" = 'X'`.
 * Returns column id -> value, or null when the condition is empty or anything else (OR, <, IN, ...).
 */
export function parseWhere(table: TableModel, where: string): Record<string, string> | null {
  const text = where.trim().replace(/^where\s+/i, "").replace(/;$/, "").trim();
  if (!text) return null;
  const cols = allColumns(table);
  const out: Record<string, string> = {};
  for (const part of text.split(/\s+and\s+/i)) {
    const m = /^\(?\s*([^=<>!\s]+)\s*=\s*('(?:[^']|'')*'|[^\s')]+)\s*\)?$/.exec(part.trim());
    if (!m) return null;
    const name = bareIdent(m[1]).toLowerCase();
    const col = cols.find((c) => c.name.toLowerCase() === name);
    if (!col) return null;
    const v = m[2];
    out[col.id] = v.startsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : v;
  }
  return out;
}

/** Which record(s) an update / delete row targets: its `where`, else the primary-key values it carries. */
function rowTarget(table: TableModel, row: DummyRow): Record<string, string> | null {
  const w = parseWhere(table, row.where);
  if (w) return w;
  const pk = allColumns(table).filter((c) => c.primaryKey && row.values[c.id] !== undefined);
  return pk.length ? Object.fromEntries(pk.map((c) => [c.id, row.values[c.id]])) : null;
}

const matches = (rec: Record<string, string>, target: Record<string, string>) =>
  Object.entries(target).every(([k, v]) => (rec[k] ?? "").trim() === v.trim());

/**
 * The state of the record an update / delete row changes, just before it: the table's earlier dummy rows (in step
 * order) are replayed — creates add records, updates change the records they target, deletes remove them — and the
 * record this row targets is returned. null for a create row, or when no earlier row created / matches it.
 */
export function dummyRowBefore(table: TableModel, row: DummyRow): Record<string, string> | null {
  if (row.action === "create") return null;
  const target = rowTarget(table, row);
  if (!target) return null;
  const rows = [...(table.dummyRows ?? [])].filter((r) => r.txNo !== null).sort(stepOrder);
  let records: Record<string, string>[] = [];
  for (const r of rows) {
    if (r.id === row.id) break;
    if (r.action === "create") { records.push({ ...r.values }); continue; }
    const t = rowTarget(table, r);
    if (!t) continue;
    if (r.action === "update") records = records.map((rec) => (matches(rec, t) ? { ...rec, ...r.values } : rec));
    else records = records.filter((rec) => !matches(rec, t));
  }
  const hit = records.filter((rec) => matches(rec, target)).at(-1);
  return hit ? { ...hit } : null;
}

export function duplicateTxRowIds(data: DesignData): Set<string> {
  const seen = new Map<string, string[]>();
  for (const t of data.tables) for (const r of t.dummyRows ?? []) {
    if (r.txNo === null || r.subTxNo === null) continue;
    const k = `${r.txNo}.${r.subTxNo}`;
    seen.set(k, [...(seen.get(k) ?? []), r.id]);
  }
  return new Set([...seen.values()].filter((ids) => ids.length > 1).flat());
}

/** Primary-key columns of a table in display order. More than one = a composite primary key. */
export function primaryKeyColumns(table: TableModel): Column[] {
  return allColumns(table).filter((c) => c.primaryKey);
}

/** Drop deleted columns from the table's indexes; an index left without columns is removed. */
export function pruneIndexes(table: TableModel): void {
  const ids = new Set(allColumns(table).map((c) => c.id));
  for (const ix of table.indexes) ix.columnIds = ix.columnIds.filter((id) => ids.has(id));
  table.indexes = table.indexes.filter((ix) => ix.columnIds.length > 0);
}

/** True when the column alone is unique: its UQ flag is set or it is the only column of a unique index. */
export function isUniqueColumn(table: TableModel, c: Column): boolean {
  return c.unique || (table.indexes ?? []).some((ix) => ix.unique && ix.columnIds.length === 1 && ix.columnIds[0] === c.id);
}

/** Name used for an index in SQL: its own name or a generated one. */
export function indexName(table: TableModel, ix: TableIndex): string {
  if (ix.name.trim()) return ix.name.trim();
  const byId = new Map(allColumns(table).map((c) => [c.id, c.name]));
  return `${ix.unique ? "uq" : "idx"}_${table.name}_${ix.columnIds.map((id) => byId.get(id) ?? "col").join("_")}`;
}

export function relationshipFor(data: DesignData, tableId: string, columnId: string): Relationship | undefined {
  return data.relationships.find((r) => r.fromTableId === tableId && r.fromColumnId === columnId);
}

/** Drop relationships whose tables/columns no longer exist. */
export function pruneRelationships(data: DesignData): void {
  const byId = new Map(data.tables.map((t) => [t.id, t]));
  data.relationships = data.relationships.filter(
    (r) => findColumn(byId.get(r.fromTableId), r.fromColumnId) && findColumn(byId.get(r.toTableId), r.toColumnId),
  );
}
