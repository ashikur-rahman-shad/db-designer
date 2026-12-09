import { ADMIN_ID, type UserGroup, type UserSummary } from "@/domain/access";
import { getDb } from "./db";
import { hashPassword, passwordProblem, verifyPassword } from "./passwords";

export class UserError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

interface UserRow { id: number; name: string; email: string; password_hash: string; created_at: string; updated_at: string }
export interface UserRecord extends UserSummary { createdAt: string; groupIds: number[] }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const now = () => new Date().toISOString();

/** The superadmin from the env, or null when ADMIN_EMAIL / ADMIN_PASSWORD are not both set. */
export function adminConfig(): { email: string; password: string; name: string } | null {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return null;
  return { email, password, name: process.env.ADMIN_NAME?.trim() || "Super admin" };
}

export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function groupIdsOf(userId: number): number[] {
  return (getDb().prepare("SELECT group_id FROM user_group_members WHERE user_id = ? ORDER BY group_id").all(userId) as { group_id: number }[]).map((r) => r.group_id);
}

const toRecord = (r: UserRow): UserRecord => ({ id: r.id, name: r.name, email: r.email, createdAt: r.created_at, groupIds: groupIdsOf(r.id) });

/** Users (in the database) and user groups. The superadmin is not a user row; see `adminConfig`. */
export const userRepository = {
  list(): UserRecord[] {
    return (getDb().prepare("SELECT * FROM users ORDER BY name COLLATE NOCASE, id").all() as UserRow[]).map(toRecord);
  },

  get(id: number): UserRecord | null {
    const r = getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
    return r ? toRecord(r) : null;
  },

  /** Names of users by id (the superadmin included), for showing owners. */
  names(ids: number[]): Map<number, string> {
    const out = new Map<number, string>();
    for (const id of new Set(ids)) {
      if (id === ADMIN_ID) out.set(id, adminConfig()?.name ?? "Super admin");
      else { const u = this.get(id); if (u) out.set(id, u.name); }
    }
    return out;
  },

  create(input: { name: unknown; email: unknown; password: unknown }): UserRecord {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const email = normalizeEmail(input.email);
    if (!name) throw new UserError("Name is required.");
    if (name.length > 100) throw new UserError("The name is too long.");
    if (!EMAIL.test(email) || email.length > 200) throw new UserError("Enter a valid email address.");
    const problem = passwordProblem(input.password);
    if (problem) throw new UserError(problem);
    if (email === normalizeEmail(adminConfig()?.email)) throw new UserError("This email address is already registered.", 409);
    if (getDb().prepare("SELECT 1 FROM users WHERE email = ?").get(email)) throw new UserError("This email address is already registered.", 409);
    const t = now();
    const r = getDb()
      .prepare("INSERT INTO users (name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(name, email, hashPassword(input.password as string), t, t);
    return this.get(Number(r.lastInsertRowid))!;
  },

  /** The user whose email and password match, or null. */
  authenticate(email: unknown, password: unknown): UserRecord | null {
    const r = getDb().prepare("SELECT * FROM users WHERE email = ?").get(normalizeEmail(email)) as UserRow | undefined;
    if (!r || typeof password !== "string" || !verifyPassword(password, r.password_hash)) return null;
    return toRecord(r);
  },

  checkPassword(id: number, password: unknown): boolean {
    const r = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(id) as { password_hash: string } | undefined;
    return !!r && typeof password === "string" && verifyPassword(password, r.password_hash);
  },

  setPassword(id: number, password: unknown): void {
    const problem = passwordProblem(password);
    if (problem) throw new UserError(problem);
    const res = getDb().prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hashPassword(password as string), now(), id);
    if (!res.changes) throw new UserError("User not found.", 404);
  },

  /**
   * Deletes a user. What they owned is not lost: their folders and designs pass to the superadmin (same tree), their
   * grants, group memberships and sessions go.
   */
  delete(id: number): boolean {
    const db = getDb();
    if (!this.get(id)) return false;
    db.transaction(() => {
      db.prepare("UPDATE folders SET owner_id = ? WHERE owner_id = ?").run(ADMIN_ID, id);
      db.prepare("UPDATE designs SET owner_id = ? WHERE owner_id = ?").run(ADMIN_ID, id);
      db.prepare("DELETE FROM acl_entries WHERE subject_type = 'user' AND subject_id = ?").run(id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
      db.prepare("DELETE FROM users WHERE id = ?").run(id); // memberships cascade
    })();
    return true;
  },

  // ---- Groups (managed by the superadmin only) ----

  groups(): UserGroup[] {
    const rows = getDb().prepare("SELECT * FROM user_groups ORDER BY name COLLATE NOCASE").all() as { id: number; name: string; description: string }[];
    const members = getDb().prepare("SELECT group_id, user_id FROM user_group_members").all() as { group_id: number; user_id: number }[];
    return rows.map((g) => ({ id: g.id, name: g.name, description: g.description, memberIds: members.filter((m) => m.group_id === g.id).map((m) => m.user_id) }));
  },

  group(id: number): UserGroup | null {
    return this.groups().find((g) => g.id === id) ?? null;
  },

  groupIdsOf,

  createGroup(name: unknown, description: unknown = ""): UserGroup {
    const n = typeof name === "string" ? name.trim() : "";
    if (!n) throw new UserError("Group name is required.");
    if (getDb().prepare("SELECT 1 FROM user_groups WHERE name = ?").get(n)) throw new UserError("A group with this name already exists.", 409);
    const r = getDb().prepare("INSERT INTO user_groups (name, description, created_at) VALUES (?, ?, ?)").run(n, typeof description === "string" ? description.trim() : "", now());
    return this.group(Number(r.lastInsertRowid))!;
  },

  updateGroup(id: number, patch: { name?: unknown; description?: unknown }): UserGroup | null {
    const g = this.group(id);
    if (!g) return null;
    const name = typeof patch.name === "string" ? patch.name.trim() : g.name;
    if (!name) throw new UserError("Group name is required.");
    const clash = getDb().prepare("SELECT id FROM user_groups WHERE name = ? AND id <> ?").get(name, id);
    if (clash) throw new UserError("A group with this name already exists.", 409);
    const description = typeof patch.description === "string" ? patch.description.trim() : g.description;
    getDb().prepare("UPDATE user_groups SET name = ?, description = ? WHERE id = ?").run(name, description, id);
    return this.group(id);
  },

  /** Replaces the group's members (unknown user ids are ignored). */
  setMembers(id: number, userIds: unknown): UserGroup | null {
    if (!this.group(id)) return null;
    const ids = Array.isArray(userIds) ? [...new Set(userIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
    const db = getDb();
    db.transaction(() => {
      db.prepare("DELETE FROM user_group_members WHERE group_id = ?").run(id);
      const add = db.prepare("INSERT INTO user_group_members (group_id, user_id) SELECT ?, id FROM users WHERE id = ?");
      for (const u of ids) add.run(id, u);
    })();
    return this.group(id);
  },

  deleteGroup(id: number): boolean {
    const db = getDb();
    let changed = 0;
    db.transaction(() => {
      db.prepare("DELETE FROM acl_entries WHERE subject_type = 'group' AND subject_id = ?").run(id);
      changed = db.prepare("DELETE FROM user_groups WHERE id = ?").run(id).changes;
    })();
    return changed > 0;
  },
};
