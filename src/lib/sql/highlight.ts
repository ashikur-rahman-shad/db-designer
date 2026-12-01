import { SQL_FUNCTIONS, SQL_KEYWORDS, type SchemaInfo } from "./complete";

/**
 * Splits SQL into coloured tokens for the SQL panel (pure). Tokens cover the whole text, in order, so joining their
 * text gives the input back. Words are told apart by the design: table names, column names, then keywords / functions.
 */
export type TokenKind = "keyword" | "function" | "table" | "column" | "string" | "number" | "comment" | "punct" | "ident" | "space";

export interface SqlToken {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set(SQL_KEYWORDS);
const FUNCTIONS = new Set(SQL_FUNCTIONS);

export function highlightSql(src: string, schema: SchemaInfo): SqlToken[] {
  const tables = new Set(schema.tables.map((t) => t.name.toLowerCase()));
  const columns = new Set(schema.tables.flatMap((t) => t.columns.map((c) => c.name.toLowerCase())));
  const out: SqlToken[] = [];
  const n = src.length;
  let i = 0;
  const push = (kind: TokenKind, end: number) => { out.push({ kind, text: src.slice(i, end) }); i = end; };
  /** The previous token that is not white space. */
  const prev = () => { for (let k = out.length - 1; k >= 0; k--) if (out[k].kind !== "space") return out[k]; return undefined; };

  const classify = (word: string, end: number): TokenKind => {
    const lower = word.toLowerCase();
    const afterDot = prev()?.text === ".";
    let j = end;
    while (j < n && /\s/.test(src[j])) j++;
    const call = src[j] === "(";
    if (afterDot) return columns.has(lower) ? "column" : "ident";
    if (call && FUNCTIONS.has(word.toUpperCase())) return "function";
    if (tables.has(lower) && !(KEYWORDS.has(word.toUpperCase()) && !afterTableWord())) return "table";
    if (columns.has(lower) && !KEYWORDS.has(word.toUpperCase())) return "column";
    if (KEYWORDS.has(word.toUpperCase())) return "keyword";
    if (call) return "function";
    if (tables.has(lower)) return "table";
    if (columns.has(lower)) return "column";
    return "ident";
  };
  /** A name that is also a keyword counts as a table right after FROM / JOIN / INTO / UPDATE / TABLE. */
  const afterTableWord = () => /^(FROM|JOIN|INTO|UPDATE|TABLE)$/i.test(prev()?.text ?? "");

  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) { let e = i; while (e < n && /\s/.test(src[e])) e++; push("space", e); continue; }
    if (ch === "-" && src[i + 1] === "-") { const e = src.indexOf("\n", i); push("comment", e < 0 ? n : e); continue; }
    if (ch === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); push("comment", e < 0 ? n : e + 2); continue; }
    if (ch === "'") {
      let e = i + 1;
      while (e < n) { if (src[e] === "'") { if (src[e + 1] === "'") { e += 2; continue; } e++; break; } e++; }
      push("string", Math.min(e, n));
      continue;
    }
    if (ch === '"' || ch === "`" || ch === "[") {
      const close = ch === "[" ? "]" : ch;
      let e = i + 1;
      while (e < n && src[e] !== close) e++;
      const name = src.slice(i + 1, e);
      const end = Math.min(e + 1, n);
      const kind = classify(name, end);
      push(kind === "keyword" || kind === "function" ? "ident" : kind, end);
      continue;
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(src[i + 1] ?? ""))) {
      const m = /^(0x[0-9a-f]+|\d*\.?\d+(e[+-]?\d+)?)/i.exec(src.slice(i));
      push("number", i + (m ? m[0].length : 1));
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let e = i;
      while (e < n && /[A-Za-z0-9_$]/.test(src[e])) e++;
      push(classify(src.slice(i, e), e), e);
      continue;
    }
    push("punct", i + 1);
  }
  return out;
}
