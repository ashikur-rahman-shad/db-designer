import { describe, expect, it } from "vitest";
import { completeSql, ghostText, referencedTables, type SchemaInfo } from "./complete";

const schema: SchemaInfo = {
  tables: [
    { name: "customer", columns: [{ name: "id", type: "INTEGER" }, { name: "customer_type", type: "TEXT" }, { name: "status", type: "TEXT" }] },
    { name: "account", columns: [{ name: "id", type: "INTEGER" }, { name: "customer_id", type: "INTEGER" }, { name: "balance", type: "NUMERIC" }] },
  ],
};
const at = (s: string, manual = false) => completeSql(s.replace("|", ""), s.indexOf("|"), schema, manual);
const labels = (s: string, manual = false) => at(s, manual)?.items.map((i) => i.label) ?? [];

describe("completeSql", () => {
  it("suggests tables first after FROM / JOIN / INTO / UPDATE", () => {
    expect(labels("SELECT * FROM cu|")[0]).toBe("customer");
    expect(labels("select * from customer c join a|")[0]).toBe("account");
    expect(labels("UPDATE a|")[0]).toBe("account");
  });

  it("suggests keywords in the case they are typed, and functions with a parenthesis", () => {
    expect(labels("sel|")[0]).toBe("select");
    expect(labels("SEL|")[0]).toBe("SELECT");
    const c = at("SELECT cou|");
    expect(c?.items.find((i) => i.kind === "function")?.insert).toBe("count(");
    expect(at("SELECT COU|")?.items.find((i) => i.kind === "function")?.insert).toBe("COUNT(");
  });

  it("puts the columns of the statement's tables first, also later in the text", () => {
    expect(labels("SELECT st| FROM customer")[0]).toBe("status");
    expect(labels("SELECT ba| FROM account")[0]).toBe("balance");
    // A word inside a name matches too, after the names that start with it.
    expect(labels("SELECT * FROM customer WHERE type|")).toContain("customer_type");
  });

  it("completes table. and alias. with that table's columns only", () => {
    expect(labels("SELECT c.| FROM customer c")).toEqual(["id", "customer_type", "status"]);
    expect(labels("SELECT a.cu| FROM account AS a")).toEqual(["customer_id"]);
    expect(labels("SELECT account.b| FROM account")).toEqual(["balance"]);
    expect(at("SELECT x.| FROM customer")).toBeNull();
  });

  it("stays quiet in strings, comments, numbers, mid-word and with nothing typed (unless asked)", () => {
    expect(at("SELECT 'cu|")).toBeNull();
    expect(at("-- cu|")).toBeNull();
    expect(at("SELECT 12|")).toBeNull();
    expect(at("SELECT cu|stomer")).toBeNull();
    expect(at("SELECT |")).toBeNull();
    expect(labels("SELECT * FROM |", true)[0]).toBe("customer");
    expect(labels("SELECT 'it''s' , cu|")[0]).toBe("customer_type");
  });

  it("gives the shadow text for an exact continuation", () => {
    const c = at("SELECT * FROM cus|");
    expect(ghostText(c, c!.items[0])).toBe("tomer");
    const w = at("SELECT type|");
    expect(ghostText(w, w!.items.find((i) => i.label === "customer_type"))).toBe("");
  });

  it("finds tables and aliases of a statement", () => {
    const r = referencedTables("select * from customer c join account on 1 where x", schema);
    expect([...r.entries()]).toEqual([["customer", "customer"], ["c", "customer"], ["account", "account"]]);
  });
});
