import { describe, expect, it } from "vitest";
import { newColumn, newTable, normalizeDesignData } from "./factory";
import { duplicateTxRowIds, pruneDummyValues, dummyRowBefore, parseWhere, scenarioBlocks, scenarioGroupTree, scenarioGroupTxNos, scenarioTableIds, transactionNumbers, transactionRows } from "./model";
import { useEditor } from "@/store/editorStore";
import type { ScenarioNode } from "./types";
import { exportJson, parseJson } from "@/lib/json";

const make = () => {
  const id = newColumn({ id: "c_id", name: "id" });
  const name = newColumn({ id: "c_name", name: "name" });
  const a = newTable({ id: "t_a", name: "a", items: [id, name] });
  const b = newTable({ id: "t_b", name: "b", items: [newColumn({ id: "c_b", name: "x" })] });
  const row = (id: string, txNo: number, subTxNo: number, values: Record<string, string>) => ({ id, txNo, subTxNo, name: "", description: "", action: "create" as const, where: "", values });
  a.dummyRows = [row("r1", 2, 1, { c_id: "1", c_name: "x" }), row("r2", 1, 1, { c_id: "2" })];
  b.dummyRows = [row("r3", 2, 2, { c_b: "y" }), row("r4", 2, 1, {})];
  return normalizeDesignData({ tables: [a, b], scenarios: [{ id: "s1", number: 7, name: "n", description: "d", transactionNos: [2, 1, 2] }] });
};

describe("dummy data and scenarios", () => {
  it("normalizes rows and scenarios", () => {
    const d = normalizeDesignData({
      tables: [{ ...newTable({ id: "t", items: [newColumn({ id: "c" })] }), dummyRows: [
        { id: "r", txNo: "3", subTxNo: -1, values: { c: 5, gone: "x" } },
        { id: "r2", txNo: 1, subTxNo: 1, name: "Open account", description: "First deposit", action: "create", where: "", values: {} },
      ] }] as never,
      scenarios: [{ number: "x", transactionNos: [3, "4", 3, "bad"] }] as never,
    });
    expect(d.tables[0].dummyRows).toEqual([
      { id: "r", txNo: 3, subTxNo: null, name: "", description: "", action: "create", where: "", values: { c: "5" } },
      { id: "r2", txNo: 1, subTxNo: 1, name: "Open account", description: "First deposit", action: "create", where: "", values: {} },
    ]);
    expect(d.scenarios[0]).toMatchObject({ number: 1, transactionNos: [3, 4] });
    expect(normalizeDesignData({}).scenarios).toEqual([]);
  });

  it("lists transactions, their steps in sub-transaction order, and duplicate pairs", () => {
    const d = make();
    expect(d.scenarios[0].transactionNos).toEqual([1, 2]);
    expect(transactionNumbers(d)).toEqual([1, 2]);
    expect(transactionRows(d, 2).map((x) => x.row.id)).toEqual(expect.arrayContaining(["r1", "r4", "r3"]));
    expect(transactionRows(d, 2).at(-1)!.row.id).toBe("r3");
    expect([...duplicateTxRowIds(d)].sort()).toEqual(["r1", "r4"]);
  });

  it("cuts a scenario into runs of consecutive rows of the same table, in transaction order", () => {
    const d = make();
    // Order: T1.1 a(r2), T2.1 a(r1) and b(r4) (a duplicate pair; table order breaks the tie), T2.2 b(r3).
    expect(scenarioBlocks(d, [1, 2]).map((b) => [b.table.name, b.rows.map((r) => r.id)])).toEqual([["a", ["r2", "r1"]], ["b", ["r4", "r3"]]]);
    // A table appears again when the story comes back to it.
    d.tables[0].dummyRows.push({ id: "r5", txNo: 3, subTxNo: 1, name: "", description: "", action: "create", where: "", values: {} });
    expect(scenarioBlocks(d, [1, 2, 3]).map((b) => b.table.name)).toEqual(["a", "b", "a"]);
    // Only the scenario's transactions.
    expect(scenarioBlocks(d, [3]).map((b) => b.rows.map((r) => r.id))).toEqual([["r5"]]);
    expect(scenarioBlocks(d, [])).toEqual([]);
    // The tables a scenario touches (highlighted on the canvas).
    expect([...scenarioTableIds(d, [3])]).toEqual(["t_a"]);
    expect([...scenarioTableIds(d, [2])].sort()).toEqual(["t_a", "t_b"]);
  });

  it("drops values of deleted columns", () => {
    const t = make().tables[0];
    t.items = t.items.filter((i) => i.id !== "c_name");
    pruneDummyValues(t);
    expect(t.dummyRows[0].values).toEqual({ c_id: "1" });
  });

  it("round-trips through JSON", () => {
    const d = make();
    const back = parseJson(exportJson({ name: "x", shortDescription: "", longDescription: "" }, d)).data;
    expect(back.tables[1].dummyRows).toEqual(d.tables[1].dummyRows);
    expect(back.scenarios).toEqual(d.scenarios);
  });

  it("store: rows, values and scenario numbers", () => {
    useEditor.setState({ data: make(), viewing: null });
    const st = useEditor.getState();
    const rid = st.addDummyRow("t_a");
    st.updateDummyRow("t_a", rid, { txNo: 3, subTxNo: 1 });
    st.setDummyValue("t_a", rid, "c_name", "z");
    st.setDummyValue("t_a", rid, "c_name", "");
    expect(useEditor.getState().data.tables[0].dummyRows.at(-1)).toMatchObject({ txNo: 3, subTxNo: 1, values: {} });
    st.deleteColumn("t_a", "c_id");
    expect(useEditor.getState().data.tables[0].dummyRows[0].values).toEqual({ c_name: "x" });
    st.addScenario();
    expect(useEditor.getState().data.scenarios.map((s) => s.number)).toEqual([7, 8]);
  });

  it("store: deleting a selected scenario clears the selection", () => {
    useEditor.setState({ data: make(), viewing: null, selection: { type: "scenario", id: "s1" } });
    useEditor.getState().deleteScenario("s1");
    expect(useEditor.getState().selection).toBeNull();
  });

  it("scenario tree: normalized (bad refs dropped, missing scenarios appended), exported and read back", () => {
    const d = normalizeDesignData({
      scenarios: [
        { id: "s1", number: 1, transactionNos: [1] },
        { id: "s2", number: 2, transactionNos: [2, 1] },
        { id: "s3", number: 3, transactionNos: [3] },
      ] as never,
      scenarioItems: [
        { kind: "scenario", id: "s2" },
        { kind: "group", id: "g1", name: "Onboarding", items: [{ kind: "scenario", id: "s1" }, { kind: "scenario", id: "nope" }, { kind: "group", id: "g2", name: "Sub", items: [] }] },
        { kind: "scenario", id: "s2" },
        "junk",
        { kind: "group", id: "g1", name: "dup id", items: [] },
      ] as never,
    });
    const ids = (items: ScenarioNode[]): unknown[] => items.map((n) => (n.kind === "group" ? { [n.id]: ids(n.items) } : n.id));
    expect(d.scenarioItems[1]).toMatchObject({ kind: "group", id: "g1", name: "Onboarding", description: "" });
    expect(d.scenarioItems[2].id).not.toBe("g1");
    expect(ids(d.scenarioItems)).toEqual(["s2", { g1: ["s1", { g2: [] }] }, { [d.scenarioItems[2].id]: [] }, "s3"]);
    expect(scenarioGroupTxNos(d, "g1")).toEqual([1]);
    expect(normalizeDesignData({}).scenarioItems).toEqual([]);
    const back = parseJson(exportJson({ name: "x", shortDescription: "", longDescription: "" }, d)).data;
    expect(back.scenarioItems).toEqual(d.scenarioItems);
  });

  it("older files: flat scenarioGroups (parentId) + groupId become the tree; dangling links and cycles go to the top", () => {
    const d = normalizeDesignData({
      scenarioGroups: [
        { id: "g1", name: "Top" },
        { id: "g2", name: "Sub", parentId: "g1" },
        { id: "g3", name: "Deep", parentId: "g2" },
        { id: "g4", name: "Lost", parentId: "nope" },
        { id: "c1", name: "Loop A", parentId: "c2" },
        { id: "c2", name: "Loop B", parentId: "c1" },
      ],
      scenarios: [
        { id: "s3", number: 3, transactionNos: [3], groupId: "g1" },
        { id: "s1", number: 1, transactionNos: [1], groupId: "g1" },
        { id: "s2", number: 2, transactionNos: [2], groupId: "g3" },
        { id: "s4", number: 4, transactionNos: [4], groupId: "gone" },
      ],
    } as never);
    const ids = (items: ScenarioNode[]): unknown[] => items.map((n) => (n.kind === "group" ? { [n.id]: ids(n.items) } : n.id));
    expect(ids(d.scenarioItems)).toEqual([{ g1: [{ g2: [{ g3: ["s2"] }] }, "s1", "s3"] }, { g4: [] }, { c1: [] }, { c2: [] }, "s4"]);
    expect(scenarioGroupTxNos(d, "g1")).toEqual([1, 2, 3]);
    expect(scenarioGroupTree(d).map((x) => `${x.group.id}:${x.depth}`)).toEqual(["g1:0", "g2:1", "g3:2", "g4:0", "c1:0", "c2:0"]);
  });

  it("store: scenarios and groups move anywhere in the tree, a group never into itself; deleting a group keeps its contents in its place", () => {
    useEditor.setState({ data: make(), viewing: null, selection: null, scenarioFocus: null });
    const st = useEditor.getState();
    const top = st.addScenarioGroup();
    const mid = st.addScenarioGroup(top);
    const leaf = st.addScenarioGroup(mid);
    const s2 = st.addScenario(mid);
    const tree = () => {
      const ids = (items: ScenarioNode[]): unknown[] => items.map((n) => (n.kind === "group" ? { [n.id]: ids(n.items) } : n.id));
      return ids(useEditor.getState().data.scenarioItems);
    };
    expect(tree()).toEqual(["s1", { [top]: [{ [mid]: [{ [leaf]: [] }, s2] }] }]);
    st.moveScenarioNode(top, leaf, null); // into its own sub-group: refused
    st.moveScenarioNode(top, top, null);
    expect(tree()).toEqual(["s1", { [top]: [{ [mid]: [{ [leaf]: [] }, s2] }] }]);
    st.moveScenarioNode("s1", mid, leaf); // into a group, before its sub-group
    st.moveScenarioNode(s2, null, top); // out to the top level, before a group
    expect(tree()).toEqual([s2, { [top]: [{ [mid]: ["s1", { [leaf]: [] }] }] }]);
    st.select({ type: "scenarioGroup", id: mid });
    st.deleteScenarioGroup(mid);
    expect(tree()).toEqual([s2, { [top]: ["s1", { [leaf]: [] }] }]);
    expect(useEditor.getState().selection).toBeNull();
    st.deleteScenario("s1");
    expect(tree()).toEqual([s2, { [top]: [{ [leaf]: [] }] }]);
    useEditor.setState({ data: make() });
  });

  it("store: a focused step only counts while its scenario is selected", () => {
    useEditor.setState({ data: make(), viewing: null, selection: null, scenarioFocus: null });
    const st = useEditor.getState();
    const f = { scenarioId: "s1", tableId: "t_a", rowId: "r1" };
    st.focusScenarioRow(f);
    expect(useEditor.getState().scenarioFocus).toEqual(f);
    st.focusScenarioRow(f); // the same step again clears it
    expect(useEditor.getState().scenarioFocus).toBeNull();
    // The table itself (rowId null) is a different target than one of its rows.
    const t = { scenarioId: "s1", tableId: "t_a", rowId: null };
    st.focusScenarioRow(f);
    st.focusScenarioRow(t);
    expect(useEditor.getState().scenarioFocus).toEqual(t);
    st.focusScenarioRow(t);
    expect(useEditor.getState().scenarioFocus).toBeNull();
  });

  it("dummy row actions: normalized, and the where condition is read as column = value pairs", () => {
    const d = normalizeDesignData({
      tables: [{ ...newTable({ id: "t", items: [newColumn({ id: "c", name: "code" })] }), dummyRows: [{ txNo: 1, action: "drop", where: 5 }, { action: "update", where: "code = 'A'" }] }] as never,
    });
    expect(d.tables[0].dummyRows.map((r) => [r.action, r.where])).toEqual([["create", ""], ["update", "code = 'A'"]]);
    const t = make().tables[0]; // a: id, name
    expect(parseWhere(t, "id = 100")).toEqual({ c_id: "100" });
    expect(parseWhere(t, "WHERE a.\"id\" = 1 and NAME = 'O''Brien';")).toEqual({ c_id: "1", c_name: "O'Brien" });
    expect(parseWhere(t, "id > 1")).toBeNull();
    expect(parseWhere(t, "id = 1 OR id = 2")).toBeNull();
    expect(parseWhere(t, "nope = 1")).toBeNull();
    expect(parseWhere(t, "  ")).toBeNull();
  });

  it("the state before an update / delete is replayed from the table's earlier rows", () => {
    const t = newTable({ id: "t", items: [newColumn({ id: "c_id", name: "id", primaryKey: true }), newColumn({ id: "c_st", name: "status" }), newColumn({ id: "c_n", name: "note" })] });
    const r = (id: string, txNo: number, action: "create" | "update" | "delete", where: string, values: Record<string, string>) =>
      ({ id, txNo, subTxNo: 1, name: "", description: "", action, where, values });
    t.dummyRows = [
      r("u2", 3, "update", "id = 1", { c_st: "paid" }),   // stored out of order: replay follows the transaction nos
      r("c1", 1, "create", "", { c_id: "1", c_st: "new", c_n: "x" }),
      r("c2", 1, "create", "", { c_id: "2", c_st: "new" }),
      r("u1", 2, "update", "", { c_id: "1", c_st: "open" }), // no where: the primary key it carries identifies the row
      r("d1", 4, "delete", "id = 1", {}),
      r("u3", 5, "update", "id = 1", { c_st: "late" }),
    ];
    t.dummyRows[1].subTxNo = 1; t.dummyRows[2].subTxNo = 2;
    expect(dummyRowBefore(t, t.dummyRows[1])).toBeNull();                                     // create: no before
    expect(dummyRowBefore(t, t.dummyRows[3])).toEqual({ c_id: "1", c_st: "new", c_n: "x" });
    expect(dummyRowBefore(t, t.dummyRows[0])).toEqual({ c_id: "1", c_st: "open", c_n: "x" });
    expect(dummyRowBefore(t, t.dummyRows[4])).toEqual({ c_id: "1", c_st: "paid", c_n: "x" });  // what gets deleted
    expect(dummyRowBefore(t, t.dummyRows[5])).toBeNull();                                     // deleted before
  });
});
