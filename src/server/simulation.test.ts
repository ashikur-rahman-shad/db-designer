import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newColumn, newDummyRow, newRelationship, newTable } from "@/domain/factory";
import type { DesignData } from "@/domain/types";
import { splitSql, sqliteSchemaText } from "@/lib/sql/sqlite";
import { deleteSimulation, ensureSimulation, insertRow, readRows, runQuery } from "./simulation";

// Never the real data folder: a throw-away DB_PATH, so the simulation folder lands in a temp dir.
let dir: string;
const prevDbPath = process.env.DB_PATH;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dbd-sim-"));
  process.env.DB_PATH = path.join(dir, "designs.db");
});
afterAll(() => {
  if (prevDbPath === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = prevDbPath;
  fs.rmSync(dir, { recursive: true, force: true });
});

function design(): DesignData {
  const cid = newColumn({ name: "id", dataType: "BIGINT", primaryKey: true, autoIncrement: true });
  const cname = newColumn({ name: "name", dataType: "VARCHAR(100)", notNull: true });
  const status = newColumn({ name: "status", dataType: "VARCHAR(10)", enumValues: "active, closed", defaultValue: "'active'" });
  const created = newColumn({ name: "created_at", dataType: "TIMESTAMP", defaultValue: "NOW()" });
  const weird = newColumn({ name: "score", dataType: "NUMBER(5,2)", check: "my_func(score) > 0" });
  const customer = newTable({
    name: "customer",
    items: [cid, cname, status, created, weird],
    dummyRows: [
      newDummyRow({ txNo: 1, subTxNo: 1, values: { [cid.id]: "1", [cname.id]: "Rahim" } }),
      newDummyRow({ txNo: 3, subTxNo: 1, action: "update", where: "id = 1", values: { [status.id]: "closed" } }),
      newDummyRow({ txNo: 2, subTxNo: 1, values: { [cid.id]: "2", [cname.id]: "Karim" } }),
      newDummyRow({ txNo: 4, subTxNo: 1, action: "delete", values: { [cid.id]: "2" } }),
    ],
  });
  const aid = newColumn({ name: "id", dataType: "INTEGER", primaryKey: true });
  const acust = newColumn({ name: "customer_id", dataType: "INTEGER", notNull: true });
  const account = newTable({
    name: "account", items: [aid, acust],
    dummyRows: [newDummyRow({ txNo: 1, subTxNo: 2, values: { [aid.id]: "10", [acust.id]: "1" } })],
  });
  return {
    tableGroups: [], regions: [], scenarios: [], scenarioItems: [],
    tables: [customer, account],
    relationships: [newRelationship({ fromTableId: account.id, fromColumnId: acust.id, toTableId: customer.id, toColumnId: cid.id, onDelete: "CASCADE" })],
  };
}

const ID = "11111111-2222-3333-4444-555555555555";
// Designs that are not in the database count as the superadmin's (user 0): simulation/<owner id>/<design id>.db.
const simFile = () => path.join(dir, "simulation", "0", `${ID}.db`);

describe("simulation database", () => {
  it("is created from the schema and filled with the dummy data in step order", () => {
    const d = design();
    const info = ensureSimulation(ID, d);
    expect(info.state).toBe("created");
    expect(fs.existsSync(simFile())).toBe(true);
    // The check with an unknown function is dropped, with a note.
    expect(info.warnings.some((w) => w.includes("my_func"))).toBe(true);
    const r = readRows(ID, "customer", 0, 50);
    expect(r.columns).toEqual(["id", "name", "status", "created_at", "score"]);
    // Karim was created (T2) and deleted by primary key (T4); Rahim updated (T3).
    expect(r.total).toBe(1);
    expect(r.rows[0].slice(0, 3)).toEqual([1, "Rahim", "closed"]);
    expect(typeof r.rows[0][3]).toBe("string"); // NOW() -> CURRENT_TIMESTAMP
    expect(readRows(ID, "account", 0, 50).rows).toEqual([[10, 1]]);
  });

  it("keeps the data when only non-schema things change, rebuilds when the schema changes", () => {
    const d = design();
    insertRow(ID, "customer", { name: "Added in simulation" });
    expect(readRows(ID, "customer", 0, 50).total).toBe(2);

    // Positions, colors, descriptions, dummy data: same schema -> kept.
    const moved = structuredClone(d);
    moved.tables[0].x += 300;
    moved.tables[0].color = "#000000";
    moved.tables[0].description = "changed";
    (moved.tables[0].items[1] as { description: string }).description = "a comment";
    moved.tables[0].dummyRows = [];
    expect(sqliteSchemaText(moved)).toBe(sqliteSchemaText(d));
    expect(ensureSimulation(ID, moved).state).toBe("kept");
    expect(readRows(ID, "customer", 0, 50).total).toBe(2);

    // A new column: rebuilt, back to the dummy data.
    const changed = structuredClone(d);
    changed.tables[0].items.push(newColumn({ name: "phone", dataType: "VARCHAR(20)" }));
    const info = ensureSimulation(ID, changed);
    expect(info.state).toBe("rebuilt");
    const r = readRows(ID, "customer", 0, 50);
    expect(r.total).toBe(1);
    expect(r.columns).toContain("phone");
  });

  it("runs scripts, enforces constraints and pages rows", () => {
    ensureSimulation(ID, design(), true);
    const q = runQuery(ID, "INSERT INTO customer (name) VALUES ('a; b'); -- comment;\nSELECT name FROM customer ORDER BY id;");
    expect(q.error).toBeUndefined();
    expect(q.results[0].changes).toBe(1);
    expect(q.results[1].rows).toEqual([["Rahim"], ["a; b"]]);

    // Enum check and foreign keys are enforced.
    expect(runQuery(ID, "INSERT INTO customer (name, status) VALUES ('x', 'nope')").error?.message).toMatch(/CHECK/);
    expect(() => insertRow(ID, "account", { id: "11", customer_id: "999" })).toThrow(/FOREIGN KEY/);
    expect(() => insertRow(ID, "customer", { name: null })).toThrow(/NOT NULL/);
    // ON DELETE CASCADE
    runQuery(ID, "DELETE FROM customer WHERE id = 1");
    expect(readRows(ID, "account", 0, 10).total).toBe(0);

    for (let i = 0; i < 30; i++) insertRow(ID, "customer", { name: `c${i}` });
    const p = readRows(ID, "customer", 99, 10); // past the end -> last page
    expect(p.total).toBe(31);
    expect(p.page).toBe(3);
    expect(p.rows).toHaveLength(1);
    expect(() => readRows(ID, "_dbd_simulation", 0, 10)).toThrow();
    expect(() => readRows(ID, "nope", 0, 10)).toThrow(/not in the simulation/);
  });

  it("rejects ids that could leave the folder, and is removed with its design", () => {
    expect(() => ensureSimulation("../evil", design())).toThrow(/Invalid design id/);
    deleteSimulation(ID, 0);
    expect(fs.existsSync(simFile())).toBe(false);
  });
});

describe("splitSql", () => {
  it("splits at semicolons outside strings, comments and trigger bodies", () => {
    expect(splitSql("select 1; select 'a;b'; -- x;\n/* y; */ select \"c;\" ;;")).toEqual(["select 1", "select 'a;b'", "-- x;\n/* y; */ select \"c;\""]);
    const trig = "CREATE TRIGGER t AFTER INSERT ON a BEGIN UPDATE a SET x = CASE WHEN 1 THEN 2 END; DELETE FROM b; END";
    expect(splitSql(`${trig}; select 2`)).toEqual([trig, "select 2"]);
  });
});
