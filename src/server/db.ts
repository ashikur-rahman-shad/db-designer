import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { designDbPath } from "./paths";

/** Bump when the schema below gains tables. A cached connection (dev hot reload) re-applies it automatically. */
const SCHEMA_VERSION = 5;
const globalForDb = globalThis as unknown as { __dbd?: Database.Database; __dbdSchema?: number };

/** Columns of \`designs\`. The table holds design content only; where a design sits in the folder tree is in \`folder_items\`. */
const DESIGNS_COLUMNS = `
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_description TEXT NOT NULL DEFAULT '',
      long_description TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL`;
const DESIGNS_COLUMN_NAMES = "id, name, short_description, long_description, data, created_at, updated_at";

const SCHEMA = `
    CREATE TABLE IF NOT EXISTS designs (${DESIGNS_COLUMNS}
    );
    -- Per-user preferences (e.g. the remembered view options), shared by every design.
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    -- Latest edit state lives in \`designs\` (data + updated_at). Each row below is an
    -- immutable snapshot created by "Save version"; numbers increment per design.
    CREATE TABLE IF NOT EXISTS design_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      design_id TEXT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      short_description TEXT NOT NULL DEFAULT '',
      long_description TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (design_id, version)
    );
    -- The home page's folder tree, kept apart from the designs: virtual folders (parent_id NULL = top level) and
    -- folder_items, which places a design (by id) in a folder. A design without a folder_items row is at the top level.
    -- Moving a design between folders only touches folder_items; the design row is never changed.
    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS folder_items (
      design_id TEXT PRIMARY KEY REFERENCES designs(id) ON DELETE CASCADE,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS folder_items_by_folder ON folder_items(folder_id);
  `;

/** Schema upgrades for existing databases. Each step is idempotent. */
function migrate(db: Database.Database, file: string) {
  // Folders gained a description (additive: existing folders get '').
  const folderCols = (db.prepare("PRAGMA table_info(folders)").all() as { name: string }[]).map((c) => c.name);
  if (!folderCols.includes("description")) db.exec("ALTER TABLE folders ADD COLUMN description TEXT NOT NULL DEFAULT ''");
  migrateDesignFolderColumn(db, file);
}

/**
 * Upgrades databases from the short-lived layout where \`designs\` had a \`folder_id\` column: copies each placement
 * into \`folder_items\`, then rebuilds \`designs\` without that column (SQLite cannot drop a column that has a foreign
 * key). A backup copy of the whole database file is written next to it first. Idempotent.
 */
function migrateDesignFolderColumn(db: Database.Database, file: string) {
  const cols = (db.prepare("PRAGMA table_info(designs)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("folder_id")) return;

  const backup = `${file}.before-folder-items-${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
  db.prepare("VACUUM INTO ?").run(backup);
  console.log(`[db] Backed up the database to ${backup} before moving folder placements out of \`designs\``);

  const before = (db.prepare("SELECT COUNT(*) AS n FROM designs").get() as { n: number }).n;
  // Foreign keys must be off while the table is swapped, or dropping \`designs\` would cascade into its versions.
  db.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      db.exec(`
        INSERT OR IGNORE INTO folder_items (design_id, folder_id, updated_at)
          SELECT d.id, d.folder_id, d.updated_at FROM designs d JOIN folders f ON f.id = d.folder_id;
        CREATE TABLE designs_rebuild (${DESIGNS_COLUMNS}
        );
        INSERT INTO designs_rebuild (${DESIGNS_COLUMN_NAMES}) SELECT ${DESIGNS_COLUMN_NAMES} FROM designs;
        DROP TABLE designs;
        ALTER TABLE designs_rebuild RENAME TO designs;
      `);
      const after = (db.prepare("SELECT COUNT(*) AS n FROM designs").get() as { n: number }).n;
      if (after !== before) throw new Error(`designs row count changed (${before} → ${after})`);
      const broken = db.prepare("PRAGMA foreign_key_check").all();
      if (broken.length) throw new Error(`foreign key check failed: ${JSON.stringify(broken.slice(0, 3))}`);
    })();
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

/** Singleton SQLite connection (survives Next.js dev hot reloads). */
export function getDb(): Database.Database {
  if (globalForDb.__dbd) {
    if (globalForDb.__dbdSchema !== SCHEMA_VERSION) {
      globalForDb.__dbd.exec(SCHEMA); // idempotent (IF NOT EXISTS): upgrades a long-lived dev-server connection
      migrate(globalForDb.__dbd, designDbPath());
      globalForDb.__dbdSchema = SCHEMA_VERSION;
    }
    return globalForDb.__dbd;
  }
  const file = designDbPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  console.log(`[db] SQLite database: ${file}`);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrate(db, file);
  globalForDb.__dbdSchema = SCHEMA_VERSION;
  globalForDb.__dbd = db;
  return db;
}
