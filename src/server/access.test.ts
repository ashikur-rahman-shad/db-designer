import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Never the real data folder.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dbd-access-"));
const prevDbPath = process.env.DB_PATH;
process.env.DB_PATH = path.join(dir, "designs.db");
process.env.ADMIN_EMAIL = "root@example.com";
process.env.ADMIN_PASSWORD = "admin-secret-123";

const { accessRepository } = await import("./accessRepository");
const { authenticate, sessionRepository, userOfToken, viewerOf } = await import("./auth");
const { designRepository } = await import("./designRepository");
const { folderRepository } = await import("./folderRepository");
const { userRepository } = await import("./userRepository");

afterAll(() => {
  if (prevDbPath === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = prevDbPath;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("users, sessions and the super admin", () => {
  it("signs up with a hashed password and logs in", () => {
    const u = userRepository.create({ name: "Ann", email: " Ann@Example.com ", password: "password1" });
    expect(u.id).toBeGreaterThan(0);
    expect(u.email).toBe("ann@example.com");
    const stored = (userRepository as unknown as { get: (id: number) => unknown }).get(u.id);
    expect(JSON.stringify(stored)).not.toContain("password1");
    expect(authenticate("ann@example.com", "password1")).toBe(u.id);
    expect(authenticate("ann@example.com", "wrong-pass")).toBeNull();
    expect(() => userRepository.create({ name: "Ann 2", email: "ANN@example.com", password: "password1" })).toThrow(/already registered/);
    expect(() => userRepository.create({ name: "X", email: "x@example.com", password: "short" })).toThrow(/at least 8/);
    expect(() => userRepository.create({ name: "X", email: "root@example.com", password: "password1" })).toThrow(/already registered/);
  });

  it("logs the super admin in from the env as user 0", () => {
    expect(authenticate("ROOT@example.com", "admin-secret-123")).toBe(0);
    expect(authenticate("root@example.com", "nope")).toBeNull();
    const token = sessionRepository.create(0);
    expect(userOfToken(token)).toMatchObject({ id: 0, isAdmin: true, email: "root@example.com" });
    sessionRepository.delete(token);
    expect(userOfToken(token)).toBeNull();
  });

  it("changes a password and ends the other sessions", () => {
    const u = userRepository.create({ name: "Pat", email: "pat@example.com", password: "password1" });
    const keep = sessionRepository.create(u.id), other = sessionRepository.create(u.id);
    userRepository.setPassword(u.id, "password2");
    sessionRepository.deleteForUser(u.id, keep);
    expect(userOfToken(keep)?.id).toBe(u.id);
    expect(userOfToken(other)).toBeNull();
    expect(authenticate("pat@example.com", "password2")).toBe(u.id);
  });
});

describe("sharing", () => {
  const ann = userRepository.create({ name: "Owner", email: "owner@example.com", password: "password1" });
  const bob = userRepository.create({ name: "Bob", email: "bob@example.com", password: "password1" });
  const eve = userRepository.create({ name: "Eve", email: "eve@example.com", password: "password1" });
  const team = userRepository.createGroup("Team");
  userRepository.setMembers(team.id, [bob.id]);
  const v = (id: number) => viewerOf(userRepository.get(id) && { id, name: "", email: "", isAdmin: false });

  const top = folderRepository.create("Projects", null, "", ann.id);
  const sub = folderRepository.create("Banking", top.id, "", 999); // inside a folder: takes the folder's owner
  const design = designRepository.create({ name: "Loans", ownerId: ann.id });
  folderRepository.placeDesign(design.id, sub.id);

  it("gives new items inside a folder to the folder's owner, and keeps each tree to one owner", () => {
    expect(folderRepository.ownerOf(sub.id)).toBe(ann.id);
    const bobs = folderRepository.create("Mine", null, "", bob.id);
    expect(() => folderRepository.move(sub.id, bobs.id)).toThrow(/owner/);
    expect(() => folderRepository.placeDesign(design.id, bobs.id)).toThrow(/owner/);
    folderRepository.delete(bobs.id);
  });

  it("is private by default; the owner and super admin always have full access", () => {
    expect(accessRepository.accessTo(v(bob.id), "design", design.id)).toBeNull();
    expect(accessRepository.accessTo(null, "design", design.id)).toBeNull();
    expect(accessRepository.accessTo(v(ann.id), "design", design.id)).toBe("owner");
    expect(accessRepository.accessTo({ id: 0, groupIds: [], isAdmin: true }, "design", design.id)).toBe("owner");
    expect(() => accessRepository.require(v(bob.id), "design", design.id, "view")).toThrow(/permission/);
    expect(() => accessRepository.require(null, "design", design.id, "view")).toThrow(/log in/);
  });

  it("inherits from folders, and a child's own settings win", () => {
    accessRepository.setConfig("folder", top.id, [
      { subjectType: "group", subjectId: team.id, level: "edit" },
      { subjectType: "registered", subjectId: 0, level: "view" },
    ]);
    expect(accessRepository.accessTo(v(bob.id), "design", design.id)).toBe("edit");
    expect(accessRepository.accessTo(v(eve.id), "design", design.id)).toBe("view");
    expect(accessRepository.accessTo(null, "design", design.id)).toBeNull();
    expect(accessRepository.sharing("design", design.id)).toMatchObject({ own: null, inheritedFrom: { id: top.id } });

    accessRepository.setConfig("design", design.id, [{ subjectType: "public", subjectId: 0, level: "view" }]);
    expect(accessRepository.accessTo(null, "design", design.id)).toBe("view");
    expect(accessRepository.accessTo(v(bob.id), "design", design.id)).toBe("view"); // own settings replace the folder's

    accessRepository.setConfig("design", design.id, []);
    expect(accessRepository.accessTo(v(eve.id), "design", design.id)).toBeNull(); // private inside a shared folder

    accessRepository.setConfig("design", design.id, null);
    expect(accessRepository.accessTo(v(eve.id), "design", design.id)).toBe("view"); // inherits again
  });

  it("lists only what a viewer can see, without leaking hidden folders", () => {
    accessRepository.setConfig("folder", top.id, []);
    accessRepository.setConfig("folder", sub.id, [{ subjectType: "user", subjectId: eve.id, level: "view" }]);
    const files = accessRepository.files(v(eve.id), ann.id);
    expect(files.folders.map((f) => [f.name, f.parentId])).toEqual([["Banking", null]]);
    expect(files.designs.map((d) => d.name)).toEqual(["Loans"]);
    expect(files.placements).toEqual({ [design.id]: sub.id });
    expect(files.sharing).toEqual({}); // only owners see sharing badges
    expect(accessRepository.files(v(ann.id), ann.id).sharing).toMatchObject({ [`folder:${sub.id}`]: "shared", [`folder:${top.id}`]: "private" });
    expect(accessRepository.sharedWith(v(eve.id)!).map((s) => s.name)).toEqual(["Banking"]);
    expect(accessRepository.files(null, ann.id).folders).toEqual([]);
  });

  it("drops grants and configs with deleted users, groups and items", () => {
    userRepository.deleteGroup(team.id);
    userRepository.delete(eve.id);
    expect(accessRepository.config("folder", sub.id)).toEqual([]);
    designRepository.delete(design.id);
    expect(accessRepository.config("design", design.id)).toBeNull();
  });

  it("passes a deleted user's files to the super admin", () => {
    const f = folderRepository.create("Kept", null, "", bob.id);
    userRepository.delete(bob.id);
    expect(folderRepository.ownerOf(f.id)).toBe(0);
  });
});
