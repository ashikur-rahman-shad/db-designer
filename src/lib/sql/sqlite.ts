import { allColumns, findColumn, indexName, parseWhere } from "@/domain/model";
import type { Column, DesignData, DummyRow, TableModel } from "@/domain/types";

/**
 * SQLite schema and seed data for the database simulation (pure: no database access, so the client can compute the
 * schema fingerprint too). The server validates the expressions (defaults, checks) against a real SQLite connection
 * before creating the tables (`server/simulation.ts`).
 *
 * Only what defines the schema goes in: table / column names, types, keys, NOT NULL, UNIQUE, defaults, checks, enum
 * values, indexes and foreign keys. Positions, colors, descriptions, groups, scenarios and dummy data do not, so editing
 * them never rebuilds the simulation database.
 */

/** Bump when the generated SQL changes shape: every simulation database is then rebuilt once. */
export const SQLITE_GENERATOR_VERSION = 1;

export const qi = (name: string) => `"${name.replace(/"/g, '""')}"`;
const lit = (text: string) => `'${text.replace(/'/g, "''")}'`;

export interface SqliteColumnPlan {
  column: Column;
  /** Declared type (SQLite keeps any type name; odd ones become TEXT). */
  type: string;
  /** `INTEGER PRIMARY KEY AUTOINCREMENT` (the single, auto-increment primary key). */
  rowidKey: boolean;
  /** Inline `PRIMARY KEY` (single-column key that is not auto-increment). */
  inlinePk: boolean;
  notNull: boolean;
  unique: boolean;
  /** DEFAULT expression as written in SQLite, or null. */
  defaultSql: string | null;
  /** CHECK expressions (enum values and the column's own check). */
  checks: string[];
}

export interface SqliteForeignKey {
  column: string;
  refTable: string;
  refColumn: string;
  onDelete: string;
  onUpdate: string;
}

export interface SqliteTablePlan {
  table: TableModel;
  columns: SqliteColumnPlan[];
  /** Composite primary key columns (table constraint), or empty. */
  compositePk: string[];
  foreignKeys: SqliteForeignKey[];
  /** CREATE INDEX statements. */
  indexes: string[];
  /** Things of the design that SQLite cannot represent (shown in the SQL panel). */
  notes: string[];
}

/** Type names SQLite accepts as written: words, optionally with numeric arguments. */
const PLAIN_TYPE = /^[A-Za-z_][A-Za-z0-9_ ]*(\(\s*-?\d+\s*(,\s*-?\d+\s*)?\))?$/;

/** Default values of other databases, as the SQLite equivalent. */
function sqliteDefault(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const u = v.toUpperCase().replace(/\s+/g, "");
  if (/^(NOW\(\)|SYSDATE|SYSTIMESTAMP|GETDATE\(\)|CURRENT_TIMESTAMP(\(\d*\))?|LOCALTIMESTAMP(\(\d*\))?|SYSDATETIME\(\))$/.test(u)) return "CURRENT_TIMESTAMP";
  if (/^(CURRENT_DATE(\(\))?|CURDATE\(\))$/.test(u)) return "CURRENT_DATE";
  if (/^(CURRENT_TIME(\(\d*\))?|CURTIME\(\))$/.test(u)) return "CURRENT_TIME";
  if (/^(GEN_RANDOM_UUID\(\)|UUID\(\)|UUID_GENERATE_V4\(\)|SYS_GUID\(\)|NEWID\(\))$/.test(u)) {
    // A random version-4 UUID, built from SQLite's own functions (works in any SQLite tool, no extension needed).
    return "(lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || "
      + "substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))))";
  }
  if (/^(TRUE|FALSE)$/.test(u)) return u === "TRUE" ? "1" : "0";
  if (/^NULL$/.test(u)) return "NULL";
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(v)) return v;
  if (/^'(?:[^']|'')*'$/.test(v)) return v;
  // Anything else is an expression: SQLite wants it in parentheses (checked against SQLite before use).
  return v.startsWith("(") && v.endsWith(")") ? v : `(${v})`;
}

/** Can `column` be referenced by a foreign key? SQLite needs it to be the whole primary key or a single-column unique key. */
function referenceable(t: TableModel, c: Column): boolean {
  const pks = allColumns(t).filter((x) => x.primaryKey);
  if (pks.length === 1 && pks[0].id === c.id) return true;
  if (c.unique) return true;
  return (t.indexes ?? []).some((ix) => ix.unique && ix.columnIds.length === 1 && ix.columnIds[0] === c.id);
}

/** How the design maps to SQLite, table by table (tables with an empty or repeated name are left out). */
export function sqlitePlan(data: DesignData): { tables: SqliteTablePlan[]; notes: string[] } {
  const notes: string[] = [];
  const seen = new Set<string>();
  const tables: SqliteTablePlan[] = [];
  for (const t of data.tables) {
    const key = t.name.trim().toLowerCase();
    if (!key) { notes.push("A table without a name is left out."); continue; }
    if (seen.has(key)) { notes.push(`Table ${t.name}: another table has the same name; this one is left out.`); continue; }
    seen.add(key);
    const cols = allColumns(t).filter((c) => c.name.trim());
    const pks = cols.filter((c) => c.primaryKey);
    const tNotes: string[] = [];
    const columns = cols.map((c): SqliteColumnPlan => {
      const declared = c.dataType.trim() || "TEXT";
      const plain = PLAIN_TYPE.test(declared);
      const rowidKey = pks.length === 1 && c.primaryKey && c.autoIncrement;
      if (c.autoIncrement && !rowidKey) tNotes.push(`${t.name}.${c.name}: auto increment needs a single-column primary key in SQLite; ignored.`);
      const enumVals = c.enumValues.split(",").map((v) => v.trim()).filter(Boolean);
      const checks: string[] = [];
      if (enumVals.length) checks.push(`${qi(c.name)} IN (${enumVals.map(lit).join(", ")})`);
      if (c.check.trim()) checks.push(c.check.trim());
      return {
        column: c,
        type: rowidKey ? "INTEGER" : plain ? declared : "TEXT",
        rowidKey,
        inlinePk: pks.length === 1 && c.primaryKey && !rowidKey,
        notNull: c.notNull && !rowidKey,
        unique: c.unique && !c.primaryKey,
        defaultSql: rowidKey ? null : sqliteDefault(c.defaultValue),
        checks,
      };
    });
    const colNames = new Set(cols.map((c) => c.id));
    const foreignKeys: SqliteForeignKey[] = [];
    for (const r of data.relationships) {
      if (r.fromTableId !== t.id || !colNames.has(r.fromColumnId)) continue;
      const to = data.tables.find((x) => x.id === r.toTableId);
      const from = findColumn(t, r.fromColumnId)!;
      const toCol = findColumn(to, r.toColumnId);
      if (!to || !toCol) continue;
      if (!referenceable(to, toCol)) {
        tNotes.push(`${t.name}.${from.name} → ${to.name}.${toCol.name}: SQLite can only reference a primary or unique key; the foreign key is left out.`);
        continue;
      }
      foreignKeys.push({ column: from.name, refTable: to.name, refColumn: toCol.name, onDelete: r.onDelete, onUpdate: r.onUpdate });
    }
    const indexes = (t.indexes ?? []).flatMap((ix) => {
      const names = ix.columnIds.map((id) => findColumn(t, id)?.name).filter((n): n is string => !!n?.trim());
      if (!names.length) return [];
      return [`CREATE ${ix.unique ? "UNIQUE " : ""}INDEX ${qi(indexName(t, ix))} ON ${qi(t.name)} (${names.map(qi).join(", ")})`];
    });
    tables.push({ table: t, columns, compositePk: pks.length > 1 ? pks.map((c) => c.name) : [], foreignKeys, indexes, notes: tNotes });
  }
  return { tables, notes: [...notes, ...tables.flatMap((t) => t.notes)] };
}

export interface DdlOptions {
  /** Leave out the DEFAULT of these column ids. */
  noDefault?: Set<string>;
  /** Leave out these CHECK expressions ("<column id>:<index>"). */
  noCheck?: Set<string>;
  /** Fallback after a failed CREATE: no defaults, checks or foreign keys at all. */
  bare?: boolean;
}

/** CREATE TABLE statement of one planned table. */
export function createTableSql(p: SqliteTablePlan, o: DdlOptions = {}): string {
  const lines = p.columns.map((c) => {
    const parts = [qi(c.column.name), c.type];
    if (c.rowidKey) parts.push("PRIMARY KEY AUTOINCREMENT");
    else if (c.inlinePk) parts.push("PRIMARY KEY");
    if (c.notNull) parts.push("NOT NULL");
    if (c.unique) parts.push("UNIQUE");
    if (c.defaultSql && !o.bare && !o.noDefault?.has(c.column.id)) parts.push(`DEFAULT ${c.defaultSql}`);
    if (!o.bare) c.checks.forEach((ck, i) => { if (!o.noCheck?.has(`${c.column.id}:${i}`)) parts.push(`CHECK (${ck})`); });
    return "  " + parts.join(" ");
  });
  if (p.compositePk.length) lines.push(`  PRIMARY KEY (${p.compositePk.map(qi).join(", ")})`);
  if (!o.bare) {
    for (const fk of p.foreignKeys) {
      lines.push(`  FOREIGN KEY (${qi(fk.column)}) REFERENCES ${qi(fk.refTable)} (${qi(fk.refColumn)}) ON DELETE ${fk.onDelete} ON UPDATE ${fk.onUpdate}`);
    }
  }
  return `CREATE TABLE ${qi(p.table.name)} (\n${lines.join(",\n")}\n)`;
}

/**
 * The schema as one text: what decides whether the simulation database must be rebuilt. Equal text = same schema.
 * (Before validation, so it depends on the design only.)
 */
export function sqliteSchemaText(data: DesignData): string {
  const { tables } = sqlitePlan(data);
  return [`-- generator ${SQLITE_GENERATOR_VERSION}`, ...tables.flatMap((p) => [createTableSql(p), ...p.indexes])].join(";\n") + ";";
}

export interface SeedStatement {
  sql: string;
  params: (string | null)[];
  /** Which dummy row it comes from, e.g. `customer T1.2`. */
  label: string;
}

/** A typed value: "" (and the word NULL) means NULL. */
const val = (v: string | undefined) => (v === undefined || v === "" || /^null$/i.test(v.trim()) ? null : v);

/**
 * The dummy data as statements, in step order across all tables (transaction no, then sub-transaction no; rows without
 * numbers last, in entry order). Creates insert, updates / deletes use the row's `where` — or its primary-key values —
 * and are skipped (with a note) when they have neither, so they can never change every row of a table.
 */
export function seedStatements(data: DesignData, planned?: SqliteTablePlan[]): { statements: SeedStatement[]; notes: string[] } {
  const plan = planned ?? sqlitePlan(data).tables;
  const byId = new Map(plan.map((p) => [p.table.id, p]));
  const rows: { p: SqliteTablePlan; r: DummyRow; k: number }[] = [];
  let k = 0;
  for (const t of data.tables) {
    const p = byId.get(t.id);
    if (p) for (const r of t.dummyRows ?? []) rows.push({ p, r, k: k++ });
  }
  rows.sort((a, b) =>
    (a.r.txNo ?? Infinity) - (b.r.txNo ?? Infinity) || (a.r.subTxNo ?? Infinity) - (b.r.subTxNo ?? Infinity) || a.k - b.k);
  const statements: SeedStatement[] = [];
  const notes: string[] = [];
  for (const { p, r } of rows) {
    const label = `${p.table.name} T${r.txNo ?? "?"}.${r.subTxNo ?? "?"}${r.name ? ` (${r.name})` : ""}`;
    const cols = p.columns.filter((c) => r.values[c.column.id] !== undefined);
    if (r.action === "create") {
      const set = cols.filter((c) => val(r.values[c.column.id]) !== null);
      statements.push(set.length
        ? { sql: `INSERT INTO ${qi(p.table.name)} (${set.map((c) => qi(c.column.name)).join(", ")}) VALUES (${set.map(() => "?").join(", ")})`, params: set.map((c) => val(r.values[c.column.id])), label }
        : { sql: `INSERT INTO ${qi(p.table.name)} DEFAULT VALUES`, params: [], label });
      continue;
    }
    const where = whereOf(p, r);
    if (!where) { notes.push(`${label}: ${r.action} without a where or primary-key values; skipped.`); continue; }
    if (r.action === "update") {
      // The key values used to find the row (no where typed) are not "set" by the update.
      const set = r.where.trim() ? cols : cols.filter((c) => !c.column.primaryKey);
      if (!set.length) { notes.push(`${label}: update sets no columns; skipped.`); continue; }
      statements.push({ sql: `UPDATE ${qi(p.table.name)} SET ${set.map((c) => `${qi(c.column.name)} = ?`).join(", ")} WHERE ${where.sql}`, params: [...set.map((c) => val(r.values[c.column.id])), ...where.params], label });
    } else {
      statements.push({ sql: `DELETE FROM ${qi(p.table.name)} WHERE ${where.sql}`, params: where.params, label });
    }
  }
  return { statements, notes };
}

/** The row's where as written, else its primary-key values (`pk = ?`). */
function whereOf(p: SqliteTablePlan, r: DummyRow): { sql: string; params: (string | null)[] } | null {
  const typed = r.where.trim().replace(/^where\s+/i, "").replace(/;\s*$/, "").trim();
  if (typed) {
    // Simple `col = value AND ...` conditions are bound as parameters (so quoting never matters); others run as written.
    const pairs = parseWhere(p.table, typed);
    if (pairs) {
      const cols = Object.keys(pairs).map((id) => p.columns.find((c) => c.column.id === id));
      if (cols.every(Boolean)) return { sql: cols.map((c) => `${qi(c!.column.name)} = ?`).join(" AND "), params: cols.map((c) => pairs[c!.column.id]) };
    }
    return { sql: `(${typed})`, params: [] };
  }
  const pk = p.columns.filter((c) => c.column.primaryKey && val(r.values[c.column.id]) !== null);
  if (!pk.length) return null;
  return { sql: pk.map((c) => `${qi(c.column.name)} = ?`).join(" AND "), params: pk.map((c) => val(r.values[c.column.id])) };
}

/**
 * Splits a script into statements at `;` outside strings, quoted names and comments. A `CREATE TRIGGER ... BEGIN ...
 * END;` stays one statement. Empty statements (and comment-only ones) are dropped.
 */
export function splitSql(src: string): string[] {
  const out: string[] = [];
  let start = 0, i = 0, depth = 0; // depth: BEGIN ... END nesting inside a trigger
  let words: string[] = []; // the statement's first words (enough to tell a CREATE TRIGGER)
  const n = src.length;
  const push = (end: number) => {
    const s = src.slice(start, end).trim();
    if (stripComments(s).trim()) out.push(s);
    start = end + 1;
    words = [];
  };
  while (i < n) {
    const ch = src[i];
    if (ch === "-" && src[i + 1] === "-") { const e = src.indexOf("\n", i); i = e < 0 ? n : e + 1; continue; }
    if (ch === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (ch === "'" || ch === '"' || ch === "`" || ch === "[") {
      const close = ch === "[" ? "]" : ch;
      i++;
      while (i < n) {
        if (src[i] === close) { if (close !== "]" && src[i + 1] === close) { i += 2; continue; } break; }
        i++;
      }
      i++;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let e = i;
      while (e < n && /[A-Za-z0-9_$]/.test(src[e])) e++;
      const w = src.slice(i, e).toUpperCase();
      if (words.length < 3) words.push(w);
      const trigger = words[0] === "CREATE" && (words[1] === "TRIGGER" || (/^TEMP(ORARY)?$/.test(words[1] ?? "") && words[2] === "TRIGGER"));
      if (trigger) {
        if (w === "BEGIN" || w === "CASE") depth++;
        else if (w === "END" && depth > 0) depth--;
      }
      i = e;
      continue;
    }
    if (ch === ";" && depth === 0) push(i);
    i++;
  }
  push(n);
  return out;
}

const stripComments = (s: string) => s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?(\*\/|$)/g, "");
