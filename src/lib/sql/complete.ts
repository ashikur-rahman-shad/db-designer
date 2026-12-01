/**
 * SQL completion for the SQL panel (pure: no DOM). Given the text and the caret, says which word is being typed and
 * what could complete it: columns (of the tables the statement uses, or of `table.` / `alias.`), tables, SQLite keywords
 * and functions — ranked by context (after FROM / JOIN / INTO / UPDATE: tables first; elsewhere: columns first).
 */

export type CompletionKind = "column" | "table" | "keyword" | "function";

export interface CompletionItem {
  /** What is shown. */
  label: string;
  /** What replaces the typed word (functions add their opening parenthesis). */
  insert: string;
  kind: CompletionKind;
  /** Extra info (a column's table and type). */
  detail?: string;
}

export interface Completion {
  /** Where the replaced word starts (it ends at the caret). */
  from: number;
  prefix: string;
  items: CompletionItem[];
}

export interface SchemaInfo {
  tables: { name: string; columns: { name: string; type: string }[] }[];
}

export const SQL_KEYWORDS = [
  "SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "JOIN", "LEFT",
  "INNER", "OUTER", "CROSS", "ON", "AS", "GROUP", "BY", "ORDER", "HAVING", "LIMIT", "OFFSET", "DISTINCT", "NULL", "IS",
  "IN", "LIKE", "GLOB", "BETWEEN", "EXISTS", "CASE", "WHEN", "THEN", "ELSE", "END", "CREATE", "TABLE", "INDEX", "VIEW",
  "DROP", "ALTER", "ADD", "COLUMN", "RENAME", "PRIMARY", "KEY", "FOREIGN", "REFERENCES", "DEFAULT", "UNIQUE", "CHECK",
  "ASC", "DESC", "UNION", "ALL", "INTERSECT", "EXCEPT", "WITH", "RECURSIVE", "RETURNING", "PRAGMA", "BEGIN", "COMMIT",
  "ROLLBACK", "TRANSACTION", "EXPLAIN", "QUERY", "PLAN", "REPLACE", "TRIGGER", "COLLATE", "NOCASE", "ESCAPE", "USING",
  "NATURAL", "IF", "TRUE", "FALSE", "CURRENT_TIMESTAMP", "CURRENT_DATE", "CURRENT_TIME", "AUTOINCREMENT", "CONFLICT",
  "IGNORE", "ABORT", "FAIL", "UPSERT", "DO", "NOTHING", "WINDOW", "OVER", "PARTITION", "ROWID",
];

export const SQL_FUNCTIONS = [
  "COUNT", "SUM", "AVG", "MIN", "MAX", "TOTAL", "GROUP_CONCAT", "COALESCE", "IFNULL", "NULLIF", "IIF", "LENGTH", "LOWER",
  "UPPER", "SUBSTR", "SUBSTRING", "TRIM", "LTRIM", "RTRIM", "INSTR", "PRINTF", "FORMAT", "ROUND", "ABS", "RANDOM", "TYPEOF",
  "CAST", "DATE", "TIME", "DATETIME", "JULIANDAY", "STRFTIME", "UNIXEPOCH", "JSON", "JSON_EXTRACT", "JSON_OBJECT",
  "JSON_ARRAY", "HEX", "QUOTE", "ROW_NUMBER", "RANK", "DENSE_RANK", "LAG", "LEAD",
];

/** Words after which a table name is expected. */
const TABLE_CONTEXT = new Set(["FROM", "JOIN", "INTO", "UPDATE", "TABLE", "EXISTS"]);
/** Words that can follow a table name and so are not its alias. */
const NOT_ALIAS = new Set([
  "WHERE", "JOIN", "LEFT", "RIGHT", "INNER", "OUTER", "CROSS", "NATURAL", "ON", "USING", "SET", "VALUES", "ORDER", "GROUP",
  "LIMIT", "HAVING", "UNION", "EXCEPT", "INTERSECT", "SELECT", "DEFAULT", "AS", "RETURNING", "WINDOW",
]);

const IDENT = /[A-Za-z0-9_$]/;

/** Is `pos` inside a string literal or a comment? (A small scanner over the text before it.) */
function inStringOrComment(text: string, pos: number): boolean {
  let i = 0;
  while (i < pos) {
    const ch = text[i];
    if (ch === "-" && text[i + 1] === "-") { const e = text.indexOf("\n", i); if (e < 0 || e >= pos) return true; i = e + 1; continue; }
    if (ch === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); if (e < 0 || e + 2 > pos) return true; i = e + 2; continue; }
    if (ch === "'") {
      let j = i + 1;
      while (j < text.length && !(text[j] === "'" && text[j + 1] !== "'")) j += text[j] === "'" ? 2 : 1;
      if (j >= pos) return true;
      i = j + 1;
      continue;
    }
    i++;
  }
  return false;
}

/** Tables (and their aliases) named in a statement: `FROM a x`, `JOIN b AS y`, `UPDATE c`, `INTO d`. */
export function referencedTables(statement: string, schema: SchemaInfo): Map<string, string> {
  const out = new Map<string, string>(); // lower-case name or alias -> table name
  const re = /\b(?:from|join|update|into)\s+["`[]?([A-Za-z_][\w$]*)["`\]]?(?:\s+(?:as\s+)?([A-Za-z_][\w$]*))?/gi;
  for (const m of statement.matchAll(re)) {
    const t = schema.tables.find((x) => x.name.toLowerCase() === m[1].toLowerCase());
    if (!t) continue;
    out.set(t.name.toLowerCase(), t.name);
    if (m[2] && !NOT_ALIAS.has(m[2].toUpperCase())) out.set(m[2].toLowerCase(), t.name);
  }
  return out;
}

/** Matches a candidate against the typed prefix: 2 = starts with it, 1 = a word inside starts with it (`type` ~ customer_type). */
function score(label: string, prefix: string): number {
  if (!prefix) return 1;
  const l = label.toLowerCase(), p = prefix.toLowerCase();
  if (l.startsWith(p)) return l === p ? 0 : 2;
  return l.split(/[_$]/).slice(1).some((part) => part.startsWith(p)) ? 1 : 0;
}

/** Keywords in the case the user types them in (lower-case prefix -> lower-case keyword). */
const caseLike = (word: string, prefix: string) => (/[a-z]/.test(prefix) && !/[A-Z]/.test(prefix) ? word.toLowerCase() : word);

/**
 * Completions at `caret`. `manual` (Ctrl+Space) also lists them with nothing typed yet; otherwise a word must have been
 * started (or a `table.` typed). Returns null when there is nothing to suggest (in a string, a comment, a number, ...).
 */
export function completeSql(text: string, caret: number, schema: SchemaInfo, manual = false): Completion | null {
  let from = caret;
  while (from > 0 && IDENT.test(text[from - 1])) from--;
  const prefix = text.slice(from, caret);
  if (/^\d/.test(prefix)) return null;
  if (IDENT.test(text[caret] ?? "")) return null; // in the middle of a word
  if (inStringOrComment(text, from)) return null;

  // The statement around the caret (between semicolons).
  const start = text.lastIndexOf(";", from - 1) + 1;
  const endAt = text.indexOf(";", caret);
  const statement = text.slice(start, endAt < 0 ? text.length : endAt);
  const refs = referencedTables(statement, schema);

  // `qualifier.` before the word: that table's (or alias's) columns only.
  const qual = /(?:["`[]?([A-Za-z_][\w$]*)["`\]]?)\.$/.exec(text.slice(Math.max(0, from - 80), from));
  if (qual) {
    const name = refs.get(qual[1].toLowerCase()) ?? schema.tables.find((t) => t.name.toLowerCase() === qual[1].toLowerCase())?.name;
    const t = name && schema.tables.find((x) => x.name === name);
    if (!t) return null;
    const items = t.columns
      .map((c) => ({ c, s: score(c.name, prefix) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map(({ c }): CompletionItem => ({ label: c.name, insert: c.name, kind: "column", detail: `${t.name} · ${c.type}` }));
    return items.length ? { from, prefix, items } : null;
  }
  if (!prefix && !manual) return null;

  const before = text.slice(start, from).trimEnd();
  const prevWord = (/([A-Za-z_]+)$/.exec(before)?.[1] ?? "").toUpperCase();
  const wantTable = TABLE_CONTEXT.has(prevWord);

  const tables: CompletionItem[] = schema.tables.map((t) => ({ label: t.name, insert: t.name, kind: "table", detail: `${t.columns.length} columns` }));
  // Columns of the tables the statement uses come first; with none named yet, every table's columns.
  const used = new Set(refs.values());
  const colTables = used.size ? schema.tables.filter((t) => used.has(t.name)) : schema.tables;
  const seen = new Set<string>();
  const columns: CompletionItem[] = [];
  for (const t of colTables) for (const c of t.columns) {
    const k = c.name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    columns.push({ label: c.name, insert: c.name, kind: "column", detail: `${t.name} · ${c.type}` });
  }
  const keywords: CompletionItem[] = SQL_KEYWORDS.map((k) => ({ label: caseLike(k, prefix), insert: caseLike(k, prefix), kind: "keyword" }));
  const functions: CompletionItem[] = SQL_FUNCTIONS.map((f) => ({ label: `${caseLike(f, prefix)}()`, insert: `${caseLike(f, prefix)}(`, kind: "function" }));

  const groups = wantTable ? [tables, columns, keywords, functions] : [columns, keywords, functions, tables];
  // Rank: group order, then "starts with" before "a word inside starts with"; stable within each.
  const ranked = groups.flatMap((g, gi) => g.map((item, i) => ({ item, gi, i, s: score(item.label.replace(/\(\)$/, ""), prefix) })))
    .filter((x) => x.s > 0)
    .sort((a, b) => (b.s === 2 ? 1 : 0) - (a.s === 2 ? 1 : 0) || a.gi - b.gi || a.i - b.i)
    .map((x) => x.item);
  const items = ranked.slice(0, 50);
  return items.length ? { from, prefix, items } : null;
}

/** The part of `item` the shadow shows after the typed prefix (only when it continues the prefix exactly). */
export function ghostText(c: Completion | null, item: CompletionItem | undefined): string {
  if (!c || !item || !c.prefix) return "";
  return item.insert.toLowerCase().startsWith(c.prefix.toLowerCase()) ? item.insert.slice(c.prefix.length) : "";
}
