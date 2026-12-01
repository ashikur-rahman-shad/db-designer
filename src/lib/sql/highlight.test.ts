import { describe, expect, it } from "vitest";
import { highlightSql } from "./highlight";

const schema = {
  tables: [
    { name: "customer", columns: [{ name: "id", type: "INTEGER" }, { name: "status", type: "TEXT" }] },
    { name: "key", columns: [{ name: "value", type: "TEXT" }] },
  ],
};
const kinds = (s: string) => highlightSql(s, schema).filter((t) => t.kind !== "space").map((t) => `${t.kind}:${t.text}`);

describe("highlightSql", () => {
  it("covers the whole text", () => {
    const s = "SELECT c.id, count(*) -- n\nFROM customer c WHERE status = 'it''s' AND id > 1.5e3; /* x */";
    expect(highlightSql(s, schema).map((t) => t.text).join("")).toBe(s);
  });

  it("tells keywords, functions, tables, columns, literals and comments apart", () => {
    expect(kinds("select c.id, Count(*) from customer c where status = 'A' -- note")).toEqual([
      "keyword:select", "ident:c", "punct:.", "column:id", "punct:,", "function:Count", "punct:(", "punct:*", "punct:)",
      "keyword:from", "table:customer", "ident:c", "keyword:where", "column:status", "punct:=", "string:'A'", "comment:-- note",
    ]);
    expect(kinds('SELECT "status", 42, x\'00\' FROM [customer]')).toEqual([
      "keyword:SELECT", 'column:"status"', "punct:,", "number:42", "punct:,", "ident:x", "string:'00'", "keyword:FROM", "table:[customer]",
    ]);
  });

  it("a table named like a keyword is a table only where a table is expected", () => {
    expect(kinds("SELECT * FROM key WHERE value IS NOT NULL ORDER BY key")).toEqual([
      "keyword:SELECT", "punct:*", "keyword:FROM", "table:key", "keyword:WHERE", "column:value", "keyword:IS", "keyword:NOT",
      "keyword:NULL", "keyword:ORDER", "keyword:BY", "keyword:key",
    ]);
  });

  it("keeps unterminated strings and comments to the end", () => {
    expect(kinds("SELECT 'abc")).toEqual(["keyword:SELECT", "string:'abc"]);
    expect(kinds("/* open")).toEqual(["comment:/* open"]);
  });
});
