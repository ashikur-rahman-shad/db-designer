import { beforeEach, describe, expect, it } from "vitest";
import { copyName } from "@/domain/copy";
import { emptyDesignData, newColumn, newGroup, newTable } from "@/domain/factory";
import { PLACE_GRID } from "@/domain/grid";
import { allColumns, allGroups, findColumn, findGroup, itemColumns } from "@/domain/model";
import type { Design, TableModel } from "@/domain/types";
import { useEditor } from "./editorStore";

const design = (tables: TableModel[]): Design => ({
  id: "d", name: "n", shortDescription: "", longDescription: "", createdAt: "", updatedAt: "",
  data: { ...emptyDesignData(), tables },
});

const load = (tables: TableModel[]) => {
  useEditor.getState().load(design(tables), { latest: 0, changedSinceVersion: false });
  useEditor.getState().setMode("edit");
};
const tables = () => useEditor.getState().data.tables;

describe("copyName", () => {
  it("adds _copy, and numbers further copies", () => {
    expect(copyName("users", () => false)).toBe("users_copy");
    const taken = new Set(["users_copy", "users_copy_2"]);
    expect(copyName("users", (n) => taken.has(n))).toBe("users_copy_3");
  });
});

describe("duplicateTable", () => {
  const id = newColumn({ name: "id", primaryKey: true, notNull: true, autoIncrement: true });
  const email = newColumn({ name: "email", unique: true });
  const grouped = newColumn({ name: "city" });
  const addr = newGroup({ name: "address", items: [grouped] });
  const base = () => newTable({
    name: "users", x: 100, y: 200, color: "#ef4444", description: "People",
    items: [id, email, addr],
    indexes: [{ id: "ix1", name: "by_email", columnIds: [email.id], unique: true }],
    dummyRows: [{ id: "r1", txNo: 1, subTxNo: 1, name: "s", description: "", action: "create", where: "", values: { [id.id]: "1" } }],
  });

  beforeEach(() => load([base()]));

  it("copies the structure beside the original, with fresh ids and a free name", () => {
    const copyId = useEditor.getState().duplicateTable(tables()[0].id)!;
    const copy = tables().find((t) => t.id === copyId)!;
    expect(tables()).toHaveLength(2);
    expect(copy.name).toBe("users_copy");
    expect([copy.x, copy.y]).toEqual([100 + PLACE_GRID, 200 + PLACE_GRID]);
    expect([copy.color, copy.description]).toEqual(["#ef4444", "People"]);
    // Same shape, different ids, and the column names are free to stay (they are unique per table).
    expect(allColumns(copy).map((c) => c.name)).toEqual(["id", "email", "city"]);
    expect(allGroups(copy).map((g) => g.name)).toEqual(["address"]);
    expect(allColumns(copy).some((c) => allColumns(tables()[0]).some((o) => o.id === c.id))).toBe(false);
    expect(allGroups(copy)[0].id).not.toBe(addr.id);
    // The copy keeps a primary key of its own (it is a different table).
    expect(findColumn(copy, allColumns(copy)[0].id)!.primaryKey).toBe(true);
    expect(useEditor.getState().selection).toEqual({ type: "table", id: copyId });
  });

  it("re-points the indexes at the copy's own columns", () => {
    const copyId = useEditor.getState().duplicateTable(tables()[0].id)!;
    const copy = tables().find((t) => t.id === copyId)!;
    const copied = copy.indexes[0];
    expect(copied).toMatchObject({ name: "by_email", unique: true });
    expect(copied.id).not.toBe("ix1");
    expect(copied.columnIds).toEqual([allColumns(copy).find((c) => c.name === "email")!.id]);
  });

  it("leaves dummy rows and relationships behind: those belong to one place in the design", () => {
    const copyId = useEditor.getState().duplicateTable(tables()[0].id)!;
    const copy = tables().find((t) => t.id === copyId)!;
    expect(copy.dummyRows).toEqual([]);
    expect(useEditor.getState().data.relationships).toEqual([]);
  });

  it("numbers further copies", () => {
    const first = tables()[0].id;
    useEditor.getState().duplicateTable(first);
    useEditor.getState().duplicateTable(first);
    expect(tables().map((t) => t.name)).toEqual(["users", "users_copy", "users_copy_2"]);
  });

  it("is an edit like any other: undoable and saved", () => {
    expect(useEditor.getState().duplicateTable(tables()[0].id)).toBeTruthy();
    expect(useEditor.getState().saveStatus).toBe("dirty");
    useEditor.getState().undo();
    expect(tables()).toHaveLength(1);
  });

  it("is refused while the design is read-only", () => {
    useEditor.getState().setMode("view");
    expect(useEditor.getState().duplicateTable(tables()[0].id)).toBeNull();
    expect(tables()).toHaveLength(1);
  });
});

describe("duplicateColumn", () => {
  it("puts the copy right after the original, in the same group, and never duplicates a key", () => {
    const id = newColumn({ name: "id", primaryKey: true, notNull: true, autoIncrement: true });
    const city = newColumn({ name: "city", notNull: true, description: "Town", unique: true });
    const addr = newGroup({ name: "address", items: [city] });
    load([newTable({ name: "users", items: [id, addr] })]);
    const t = tables()[0];

    const copyId = useEditor.getState().duplicateColumn(t.id, city.id)!;
    const group = findGroup(tables()[0], addr.id)!;
    expect(group.items.map((i) => i.id)).toEqual([city.id, copyId]);
    const copy = findColumn(tables()[0], copyId)!;
    expect(copy.name).toBe("city_copy");
    // Everything that describes the column comes along ...
    expect([copy.notNull, copy.unique, copy.description]).toEqual([true, true, "Town"]);

    // ... except what only one column of a table may be.
    const pkCopyId = useEditor.getState().duplicateColumn(t.id, id.id)!;
    const pkCopy = findColumn(tables()[0], pkCopyId)!;
    expect([pkCopy.primaryKey, pkCopy.autoIncrement]).toEqual([false, false]);
    expect(pkCopy.name).toBe("id_copy");
    expect(tables()[0].items.map((i) => i.id)).toEqual([id.id, pkCopyId, addr.id]);
  });
});

describe("duplicateGroup", () => {
  it("copies the group with its content, renaming the copied columns so the table stays valid", () => {
    const inner = newColumn({ name: "line1" });
    const sub = newGroup({ name: "street", items: [inner] });
    const city = newColumn({ name: "city" });
    const addr = newGroup({ name: "address", items: [city, sub] });
    load([newTable({ name: "users", items: [newColumn({ name: "id" }), addr] })]);
    const t = tables()[0];

    const copyId = useEditor.getState().duplicateGroup(t.id, addr.id)!;
    const copy = findGroup(tables()[0], copyId)!;
    expect(copy.name).toBe("address_copy");
    expect(tables()[0].items.map((i) => i.id)).toEqual([tables()[0].items[0].id, addr.id, copyId]);
    // Column names are unique within a table, so the copies are renamed; sub-groups come along.
    expect(itemColumns(copy.items).map((c) => c.name)).toEqual(["city_copy", "line1_copy"]);
    expect(copy.items.map((i) => i.kind)).toEqual(["column", "group"]);
    const names = allColumns(tables()[0]).map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("the canvas right-click menu", () => {
  beforeEach(() => load([newTable({ name: "users" })]));

  it("opens on a target and closes again", () => {
    const id = tables()[0].id;
    useEditor.getState().openCanvasMenu({ at: { x: 10, y: 20 }, target: { type: "table", id } });
    expect(useEditor.getState().canvasMenu).toEqual({ at: { x: 10, y: 20 }, target: { type: "table", id } });
    useEditor.getState().closeCanvasMenu();
    expect(useEditor.getState().canvasMenu).toBeNull();
  });

  it("is view state: opening it is never an edit", () => {
    const rev = useEditor.getState().rev;
    useEditor.getState().openCanvasMenu({ at: { x: 0, y: 0 }, target: { type: "canvas", x: 40, y: 40 } });
    expect(useEditor.getState().rev).toBe(rev);
  });

  it("closes when what it is about could change under it", () => {
    const open = () => useEditor.getState().openCanvasMenu({ at: { x: 0, y: 0 }, target: { type: "table", id: tables()[0].id } });
    open();
    useEditor.getState().setActiveLayer("regions");
    expect(useEditor.getState().canvasMenu).toBeNull();
    open();
    useEditor.getState().setMode("view");
    expect(useEditor.getState().canvasMenu).toBeNull();
    useEditor.getState().setMode("edit");
    open();
    useEditor.getState().openDetail(tables()[0].id);
    expect(useEditor.getState().canvasMenu).toBeNull();
    useEditor.getState().openDetail(null);
  });
});
