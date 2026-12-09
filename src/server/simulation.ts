import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DesignData } from "@/domain/types";
import { createTableSql, qi, seedStatements, splitSql, sqlitePlan, sqliteSchemaText, type DdlOptions } from "@/lib/sql/sqlite";
import type { Cell, PageResult, QueryResult, SimulationInfo, StatementResult } from "@/lib/simulationTypes";
import { ADMIN_ID } from "@/domain/access";
import { designRepository } from "./designRepository";
import { designDbPath } from "./paths";

/**
 * Simulation databases: one SQLite file per design, `data/simulation/<owner user id>/<design id>.db` (next to the design database, so
 * `DB_PATH` moves them too). Built from the design's schema and filled with its dummy data; rebuilt — dropping
 * whatever was added since — only when the schema changes (see `sqliteSchemaText`).
 *
 * The file holds one bookkeeping table, `_dbd_simulation` (schema fingerprint, build notes).
 */
export const META_TABLE = "_dbd_simulation";
/** Rows a query returns at most (the rest is counted, not sent). */
export const MAX_RESULT_ROWS = 1000;
const MAX_STATEMENTS = 200;

export class SimulationError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const simRoot = () => path.join(path.dirname(designDbPath()), "simulation");

/** The folder of one user's simulation databases: `simulation/<owner user id>/`. */
function simDir(ownerId: number): string {
  return path.join(simRoot(), String(ownerId));
}

/** The design's simulation file. `ownerId` defaults to the design's owner (pass it when the design is already gone). */
function simFile(designId: string, ownerId?: number): string {
  // Design ids are UUIDs; anything else could escape the folder.
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(designId)) throw new SimulationError("Invalid design id.");
  const file = path.join(simDir(ownerId ?? designRepository.ownerOf(designId) ?? ADMIN_ID), `${designId}.db`);
  // Files from before per-user folders sat directly in simulation/: move one into its owner's folder on first use.
  const legacy = path.join(simRoot(), `${designId}.db`);
  if (!fs.existsSync(file) && fs.existsSync(legacy)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const ext of ["", "-wal", "-shm", "-journal"]) if (fs.existsSync(legacy + ext)) fs.renameSync(legacy + ext, file + ext);
  }
  return file;
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

function removeFiles(file: string) {
  for (const f of [file, `${file}-journal`, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
}

function readMeta(db: Database.Database): Record<string, string> | null {
  try {
    const rows = db.prepare(`SELECT key, value FROM ${qi(META_TABLE)}`).all() as { key: string; value: string }[];
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch {
    return null; // no bookkeeping table: not built by us (or dropped) -> rebuild
  }
}

/** Removes a design's simulation database (when the design is deleted; pass the owner it had). */
export function deleteSimulation(designId: string, ownerId: number): void {
  removeFiles(simFile(designId, ownerId));
}

/** Moves every simulation database of one user to another (a deleted user's designs pass to the superadmin). */
export function moveSimulations(fromUserId: number, toUserId: number): void {
  const from = simDir(fromUserId), to = simDir(toUserId);
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) fs.renameSync(path.join(from, f), path.join(to, f));
  fs.rmSync(from, { recursive: true, force: true });
}

/**
 * Makes sure the design's simulation database exists with the design's current schema: creates it, rebuilds it when the
 * schema changed (or `reset`), otherwise leaves it — and the data added to it — as it is.
 */
export function ensureSimulation(designId: string, data: DesignData, reset = false): SimulationInfo {
  const file = simFile(designId);
  const schema = sqliteSchemaText(data);
  const fingerprint = hash(schema);
  const exists = fs.existsSync(file);
  if (exists && !reset) {
    let meta: Record<string, string> | null = null;
    try {
      const db = new Database(file, { readonly: true, fileMustExist: true });
      try { meta = readMeta(db); } finally { db.close(); }
    } catch { meta = null; } // unreadable file -> rebuilt below
    if (meta?.fingerprint === fingerprint) {
      return { state: "kept", schema, builtAt: meta.built_at ?? "", warnings: JSON.parse(meta.warnings ?? "[]"), file: path.basename(file) };
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Built in a temporary file, then moved into place: a failed build never leaves a half-made database behind.
  const tmp = `${file}.building`;
  removeFiles(tmp);
  const builtAt = new Date().toISOString();
  let warnings: string[];
  const db = new Database(tmp);
  try {
    warnings = build(db, data);
    db.prepare(`CREATE TABLE ${qi(META_TABLE)} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`).run();
    const put = db.prepare(`INSERT INTO ${qi(META_TABLE)} (key, value) VALUES (?, ?)`);
    put.run("fingerprint", fingerprint);
    put.run("built_at", builtAt);
    put.run("warnings", JSON.stringify(warnings));
    put.run("schema", schema);
  } catch (e) {
    db.close();
    removeFiles(tmp);
    throw e;
  }
  db.close();
  removeFiles(file);
  fs.renameSync(tmp, file);
  return { state: exists ? "rebuilt" : "created", schema, builtAt, warnings, file: path.basename(file) };
}

/** Creates the tables and indexes, then loads the dummy data. Returns what did not work out. */
function build(db: Database.Database, data: DesignData): string[] {
  const { tables, notes } = sqlitePlan(data);
  const warnings = [...notes];
  const can = (sql: string) => { try { db.prepare(sql); return true; } catch { return false; } };
  const created = new Set<string>();
  for (const p of tables) {
    // Expressions written for another database (functions SQLite lacks, ...) are dropped one by one, with a warning.
    const o: DdlOptions = { noDefault: new Set(), noCheck: new Set() };
    const probeRow = `(SELECT ${p.columns.map((c) => `NULL AS ${qi(c.column.name)}`).join(", ") || "NULL"})`;
    for (const c of p.columns) {
      if (c.defaultSql && !can(`SELECT ${c.defaultSql}`)) {
        o.noDefault!.add(c.column.id);
        warnings.push(`${p.table.name}.${c.column.name}: default ${c.column.defaultValue.trim()} is not valid in SQLite; left out.`);
      }
      c.checks.forEach((ck, i) => {
        if (!can(`SELECT 1 FROM ${probeRow} WHERE (${ck})`)) {
          o.noCheck!.add(`${c.column.id}:${i}`);
          warnings.push(`${p.table.name}.${c.column.name}: check (${ck}) is not valid in SQLite; left out.`);
        }
      });
    }
    try {
      db.exec(createTableSql(p, o));
      created.add(p.table.id);
    } catch (e) {
      try {
        db.exec(createTableSql(p, { bare: true }));
        created.add(p.table.id);
        warnings.push(`${p.table.name}: created without defaults, checks and foreign keys (${(e as Error).message}).`);
      } catch (e2) {
        warnings.push(`${p.table.name}: could not be created (${(e2 as Error).message}).`);
      }
    }
  }
  for (const p of tables) {
    if (!created.has(p.table.id)) continue;
    for (const ix of p.indexes) {
      try { db.exec(ix); } catch (e) { warnings.push(`${p.table.name}: index not created (${(e as Error).message}).`); }
    }
  }

  // Dummy data, in step order. Foreign keys are checked once at the end (rows may be typed in any order).
  const seed = seedStatements(data, tables.filter((p) => created.has(p.table.id)));
  warnings.push(...seed.notes);
  db.pragma("foreign_keys = OFF");
  let failed = 0;
  db.transaction(() => {
    for (const s of seed.statements) {
      try { db.prepare(s.sql).run(...s.params); } catch (e) {
        failed++;
        if (failed <= 50) warnings.push(`Dummy row ${s.label}: ${(e as Error).message}`);
      }
    }
  })();
  if (failed > 50) warnings.push(`… and ${failed - 50} more dummy rows could not be loaded.`);
  const fk = db.pragma("foreign_key_check") as { table: string; rowid: number; parent: string }[];
  const byTable = new Map<string, number>();
  for (const v of fk) byTable.set(`${v.table} → ${v.parent}`, (byTable.get(`${v.table} → ${v.parent}`) ?? 0) + 1);
  for (const [k, n] of byTable) warnings.push(`Dummy data: ${n} row${n === 1 ? "" : "s"} of ${k} point${n === 1 ? "s" : ""} to a missing parent row.`);
  return warnings;
}

/** Opens a design's simulation database (it must exist: the simulation is started with `ensureSimulation`). */
function open(designId: string): Database.Database {
  const file = simFile(designId);
  if (!fs.existsSync(file)) throw new SimulationError("The simulation database does not exist yet: start the simulation first.", 409);
  const db = new Database(file, { fileMustExist: true });
  db.pragma("foreign_keys = ON");
  return db;
}

function withDb<T>(designId: string, fn: (db: Database.Database) => T): T {
  const db = open(designId);
  try { return fn(db); } finally { db.close(); }
}

const cell = (v: unknown): Cell => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "bigint") return v.toString();
  if (Buffer.isBuffer(v)) return `x'${v.subarray(0, 64).toString("hex")}${v.length > 64 ? "…" : ""}'`;
  return String(v);
};

/** Runs a script (one or more statements) against the simulation database. */
export function runQuery(designId: string, script: string): QueryResult {
  const statements = splitSql(script);
  if (statements.length > MAX_STATEMENTS) throw new SimulationError(`Too many statements (at most ${MAX_STATEMENTS} at once).`);
  return withDb(designId, (db) => {
    const results: StatementResult[] = [];
    for (let i = 0; i < statements.length; i++) {
      const sql = statements[i];
      const t0 = performance.now();
      try {
        const stmt = db.prepare(sql);
        if (stmt.reader) {
          stmt.raw(true);
          const columns = stmt.columns().map((c) => c.name);
          const rows: Cell[][] = [];
          let truncated = false;
          for (const r of stmt.iterate() as Iterable<unknown[]>) {
            if (rows.length >= MAX_RESULT_ROWS) { truncated = true; break; }
            rows.push(r.map(cell));
          }
          results.push({ sql, columns, rows, truncated, ms: performance.now() - t0 });
        } else {
          const info = stmt.run();
          results.push({ sql, changes: info.changes, lastInsertRowid: typeof info.lastInsertRowid === "bigint" ? info.lastInsertRowid.toString() : info.lastInsertRowid, ms: performance.now() - t0 });
        }
      } catch (e) {
        return { results, error: { index: i, sql, message: (e as Error).message } };
      }
    }
    return { results };
  });
}

function assertTable(db: Database.Database, table: string) {
  const ok = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  if (!ok || table === META_TABLE) throw new SimulationError(`Table ${table} is not in the simulation database (rebuild it after schema changes).`, 404);
}

/** One page of a table's rows, in insertion (rowid) order. */
export function readRows(designId: string, table: string, page: number, pageSize: number): PageResult {
  const size = Math.min(500, Math.max(1, Math.floor(pageSize) || 50));
  return withDb(designId, (db) => {
    assertTable(db, table);
    const total = (db.prepare(`SELECT COUNT(*) AS n FROM ${qi(table)}`).get() as { n: number }).n;
    const last = Math.max(0, Math.ceil(total / size) - 1);
    const p = Math.min(last, Math.max(0, Math.floor(page) || 0));
    const stmt = db.prepare(`SELECT * FROM ${qi(table)} LIMIT ? OFFSET ?`).raw(true);
    const columns = stmt.columns().map((c) => c.name);
    const rows = (stmt.all(size, p * size) as unknown[][]).map((r) => r.map(cell));
    return { columns, rows, total, page: p, pageSize: size };
  });
}

/** Inserts one row; columns left out get their default (or NULL). Returns the new row's rowid. */
export function insertRow(designId: string, table: string, values: Record<string, string | null>): { rowid: number | string } {
  return withDb(designId, (db) => {
    assertTable(db, table);
    const existing = new Set((db.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as { name: string }[]).map((c) => c.name));
    const cols = Object.keys(values).filter((c) => existing.has(c));
    const unknown = Object.keys(values).filter((c) => !existing.has(c));
    if (unknown.length) throw new SimulationError(`Unknown column${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}.`);
    const sql = cols.length
      ? `INSERT INTO ${qi(table)} (${cols.map(qi).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`
      : `INSERT INTO ${qi(table)} DEFAULT VALUES`;
    try {
      const info = db.prepare(sql).run(...cols.map((c) => values[c]));
      return { rowid: typeof info.lastInsertRowid === "bigint" ? info.lastInsertRowid.toString() : info.lastInsertRowid };
    } catch (e) {
      throw new SimulationError((e as Error).message);
    }
  });
}
