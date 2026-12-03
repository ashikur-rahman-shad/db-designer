import { describe, expect, it } from "vitest";
import { buildFolderTree, countDesigns, filterFolderTree, folderPath, isWithin } from "./folderTree";
import type { DesignSummary, Folder } from "./types";

const f = (id: string, name: string, parentId: string | null = null): Folder => ({ id, name, description: "", parentId, createdAt: "", updatedAt: "" });
const d = (id: string, folderId: string | null, name = id): DesignSummary & { folderId: string | null } =>
  ({ id, name, folderId, shortDescription: "", longDescription: "", tableCount: 0, createdAt: "", updatedAt: "" });
/** designId → folderId for test designs. */
const place = (list: { id: string; folderId: string | null }[]) => Object.fromEntries(list.filter((x) => x.folderId).map((x) => [x.id, x.folderId!]));
const build = (fs: Folder[], ds: ReturnType<typeof d>[]) => buildFolderTree(fs, ds, place(ds));

const folders = [f("b", "Beta"), f("a", "alpha"), f("a1", "Child", "a"), f("a1x", "Grand", "a1")];

describe("folderTree", () => {
  it("builds a sorted tree and places designs", () => {
    const t = build(folders, [d("r", null), d("x", "a1x"), d("lost", "gone")]);
    expect(t.folders.map((n) => n.folder.id)).toEqual(["a", "b"]);
    expect(t.folders[0].folders[0].folders[0].designs.map((x) => x.id)).toEqual(["x"]);
    expect(t.designs.map((x) => x.id)).toEqual(["r", "lost"]); // unknown folder → top level
    expect(countDesigns(t.folders[0])).toBe(1);
  });

  it("never hides folders whose ancestry loops", () => {
    const t = build([f("p", "P", "q"), f("q", "Q", "p")], []);
    expect(t.folders.map((n) => n.folder.id).sort()).toEqual(["p", "q"]);
  });

  it("isWithin / folderPath", () => {
    expect(isWithin(folders, "a1x", "a")).toBe(true);
    expect(isWithin(folders, "a", "a")).toBe(true);
    expect(isWithin(folders, "b", "a")).toBe(false);
    expect(isWithin(folders, null, "a")).toBe(false);
    expect(folderPath(folders, "a1x")).toBe("alpha / Child / Grand");
  });

  it("filters to matches and the folders leading to them", () => {
    const t = build(folders, [d("x", "a1x", "Orders"), d("y", "b", "Users"), d("z", null, "orders2")]);
    const r = filterFolderTree(t, "order");
    expect(r.folders.map((n) => n.folder.id)).toEqual(["a"]);
    expect(r.folders[0].folders[0].folders[0].designs.map((x) => x.id)).toEqual(["x"]);
    expect(r.designs.map((x) => x.id)).toEqual(["z"]);
    expect(filterFolderTree(t, "beta").folders[0].designs.map((x) => x.id)).toEqual(["y"]); // folder name match keeps contents
    expect(filterFolderTree(t, "  ")).toBe(t);
  });
});

describe("folderTree navigation helpers", async () => {
  const { allDesigns, allFolderNodes, findFolderNode, folderAncestors, sortDesigns } = await import("./folderTree");
  const t = build(folders, [d("x", "a1x"), d("y", "a1"), d("r", null)]);
  it("finds nodes, ancestors and flattens subtrees", () => {
    expect(findFolderNode(t, null)).toBe(t);
    expect(findFolderNode(t, "nope")).toBeNull();
    const a1 = findFolderNode(t, "a1")!;
    expect(allDesigns(a1).map((x) => x.id)).toEqual(["y", "x"]);
    expect(allFolderNodes(t).map((n) => n.folder.id)).toEqual(["a", "a1", "a1x", "b"]);
    expect(folderAncestors(folders, "a1x").map((f) => f.id)).toEqual(["a", "a1", "a1x"]);
    expect(folderAncestors(folders, null)).toEqual([]);
  });
  it("sorts designs", () => {
    const list = [
      { ...d("1", null, "b"), tableCount: 1, updatedAt: "2", createdAt: "3" },
      { ...d("2", null, "A"), tableCount: 5, updatedAt: "3", createdAt: "1" },
      { ...d("3", null, "c"), tableCount: 1, updatedAt: "1", createdAt: "2" },
    ];
    expect(sortDesigns(list, "name").map((x) => x.id)).toEqual(["2", "1", "3"]);
    expect(sortDesigns(list, "updated").map((x) => x.id)).toEqual(["2", "1", "3"]);
    expect(sortDesigns(list, "tables").map((x) => x.id)).toEqual(["2", "1", "3"]);
    expect(sortDesigns(list, "created").map((x) => x.id)).toEqual(["1", "3", "2"]);
  });
});

describe("orderEntries", async () => {
  const { orderEntries } = await import("./folderTree");
  const fs = buildFolderTree([f("a", "A folder"), f("c", "C folder")], []).folders;
  const ds = [{ ...d("b", null, "b db design"), updatedAt: "9" }];
  const names = (list: ReturnType<typeof orderEntries>) => list.map((e) => (e.kind === "folder" ? e.node.folder.name : e.design.name));
  it("folders first, or mixed alphabetically", () => {
    expect(names(orderEntries(fs, ds, "name", true))).toEqual(["A folder", "C folder", "b db design"]);
    expect(names(orderEntries(fs, ds, "name", false))).toEqual(["A folder", "b db design", "C folder"]);
  });
  it("mixed by another sort uses each item's own value, ties by name", () => {
    expect(names(orderEntries(fs, ds, "updated", false))).toEqual(["b db design", "A folder", "C folder"]);
  });
});

describe("folder descriptions in search", () => {
  it("a folder whose description matches is kept with its contents", () => {
    const fs = [{ ...f("x", "Archive"), description: "Retired banking schemas" }, f("y", "Other")];
    const t = build(fs, [d("k", "x", "kept")]);
    const r = filterFolderTree(t, "banking");
    expect(r.folders.map((n) => n.folder.id)).toEqual(["x"]);
    expect(r.folders[0].designs.map((x) => x.id)).toEqual(["k"]);
  });
});
