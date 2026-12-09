import { describe, expect, it } from "vitest";
import {
  accessFor, accessMap, allows, designHref, folderHref, idKey, keyOfSegment, levelFromEntries, nodeKey, normalizeEntries,
  resolveSegments, safeNext, segmentOf, type AclEntry, type Viewer,
} from "./access";

const owner: Viewer = { id: 1, groupIds: [], isAdmin: false };
const bob: Viewer = { id: 2, groupIds: [10], isAdmin: false };
const carol: Viewer = { id: 3, groupIds: [], isAdmin: false };
const admin: Viewer = { id: 0, groupIds: [], isAdmin: true };

describe("permission rules", () => {
  it("is private by default, and owners and the super admin can always do anything", () => {
    expect(accessFor(null, 1, [null, null])).toBeNull();
    expect(accessFor(bob, 1, [null])).toBeNull();
    expect(accessFor(owner, 1, [[]])).toBe("owner");
    expect(accessFor(admin, 1, [[]])).toBe("owner");
  });

  it("matches public, registered, user and group grants; the strongest wins", () => {
    const pub: AclEntry[] = [{ subjectType: "public", subjectId: 0, level: "view" }];
    expect(levelFromEntries(pub, null)).toBe("view");
    const reg: AclEntry[] = [{ subjectType: "registered", subjectId: 0, level: "edit" }];
    expect(levelFromEntries(reg, null)).toBeNull();
    expect(levelFromEntries(reg, carol)).toBe("edit");
    const mixed: AclEntry[] = [
      { subjectType: "registered", subjectId: 0, level: "view" },
      { subjectType: "group", subjectId: 10, level: "edit" },
      { subjectType: "user", subjectId: 3, level: "view" },
    ];
    expect(levelFromEntries(mixed, bob)).toBe("edit"); // through group 10
    expect(levelFromEntries(mixed, carol)).toBe("view");
    expect(levelFromEntries(mixed, null)).toBeNull();
  });

  it("uses the nearest config: a child's own settings override its folder's", () => {
    const shared: AclEntry[] = [{ subjectType: "user", subjectId: 2, level: "edit" }];
    expect(accessFor(bob, 1, [null, shared])).toBe("edit"); // inherits
    expect(accessFor(bob, 1, [[], shared])).toBeNull(); // made private inside a shared folder
    expect(accessFor(carol, 1, [[{ subjectType: "public", subjectId: 0, level: "view" }], []])).toBe("view"); // public inside private
  });

  it("allows() compares levels", () => {
    expect(allows("owner", "edit")).toBe(true);
    expect(allows("edit", "view")).toBe(true);
    expect(allows("view", "edit")).toBe(false);
    expect(allows(null, "view")).toBe(false);
  });

  it("normalizeEntries keeps valid grants, one per subject", () => {
    expect(normalizeEntries([
      { subjectType: "public", subjectId: 99, level: "view" },
      { subjectType: "user", subjectId: 5, level: "view" },
      { subjectType: "user", subjectId: 5, level: "edit" },
      { subjectType: "nobody", subjectId: 1, level: "view" },
      { subjectType: "group", subjectId: -1, level: "view" },
      { subjectType: "group", subjectId: 4, level: "admin" },
    ])).toEqual([
      { subjectType: "public", subjectId: 0, level: "view" },
      { subjectType: "user", subjectId: 5, level: "edit" },
    ]);
    expect(normalizeEntries("x")).toEqual([]);
  });

  it("accessMap works out every item of a tree, inheriting down folders", () => {
    const folders = [{ id: "a", parentId: null }, { id: "b", parentId: "a" }, { id: "c", parentId: "b" }];
    const configs = new Map<string, AclEntry[]>([
      [nodeKey("folder", "a"), [{ subjectType: "user", subjectId: 2, level: "view" }]],
      [nodeKey("folder", "c"), []],
      [nodeKey("design", "d3"), [{ subjectType: "public", subjectId: 0, level: "view" }]],
    ]);
    const placements = { d1: "b", d2: "c", d3: "c" };
    const m = accessMap(bob, 1, folders, ["d1", "d2", "d3", "top"], placements, configs);
    expect(Object.fromEntries(m)).toEqual({ "folder:a": "view", "folder:b": "view", "design:d1": "view", "design:d3": "view" });
    expect([...accessMap(null, 1, folders, ["d3"], placements, configs).keys()]).toEqual(["design:d3"]);
    expect(accessMap(owner, 1, folders, ["top"], placements, configs).get("design:top")).toBe("owner");
  });
});

describe("addresses", () => {
  const F = [
    { id: "aaaaaaaa-1111-2222-3333-444444444444", name: "Banking", parentId: null },
    { id: "bbbbbbbb-1111-2222-3333-444444444444", name: "Core Loans", parentId: "aaaaaaaa-1111-2222-3333-444444444444" },
  ];
  const D = [{ id: "cccccccc-1111-2222-3333-444444444444", name: "Loan schema" }, { id: "dddddddd-1111-2222-3333-444444444444", name: "Top" }];
  const P = { "cccccccc-1111-2222-3333-444444444444": "bbbbbbbb-1111-2222-3333-444444444444" };

  it("builds readable paths with id keys", () => {
    expect(idKey(F[0].id)).toBe("aaaaaaaa11");
    expect(segmentOf(F[1])).toBe("core-loans-bbbbbbbb11");
    expect(folderHref(7, F, F[1].id)).toBe("/files/7/banking-aaaaaaaa11/core-loans-bbbbbbbb11");
    expect(designHref(7, F, P, D[0])).toBe("/files/7/banking-aaaaaaaa11/core-loans-bbbbbbbb11/loan-schema-cccccccc11");
    expect(folderHref(7, F, null)).toBe("/files/7");
    expect(segmentOf({ id: "eeeeeeee-0000", name: "  ✨ " })).toBe("item-eeeeeeee00");
    expect(keyOfSegment("loan-schema-cccccccc11")).toBe("cccccccc11");
    expect(keyOfSegment("no-key-here")).toBeNull();
  });

  it("resolves paths, ignoring the name part and tolerating moved folders", () => {
    expect(resolveSegments(F, D, P, [])).toEqual({ kind: "root" });
    expect(resolveSegments(F, D, P, ["banking-aaaaaaaa11", "core-loans-bbbbbbbb11"])).toEqual({ kind: "folder", id: F[1].id });
    expect(resolveSegments(F, D, P, ["old-name-aaaaaaaa11"])).toEqual({ kind: "folder", id: F[0].id });
    expect(resolveSegments(F, D, P, ["banking-aaaaaaaa11", "core-loans-bbbbbbbb11", "loan-schema-cccccccc11"])).toEqual({ kind: "design", id: D[0].id });
    // The folders above a design left out (hidden from the viewer, or moved since): found by its own key.
    expect(resolveSegments(F, D, P, ["loan-schema-cccccccc11"])).toEqual({ kind: "design", id: D[0].id });
    expect(resolveSegments(F, D, P, ["top-dddddddd11"])).toEqual({ kind: "design", id: D[1].id });
    expect(resolveSegments(F, D, P, ["nothing-ffffffff11"])).toBeNull();
    expect(resolveSegments(F, D, P, ["no key"])).toBeNull();
  });

  it("safeNext only allows local paths", () => {
    expect(safeNext("/files/3")).toBe("/files/3");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
  });
});
