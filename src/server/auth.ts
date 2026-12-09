import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_ID, type SessionUser, type Viewer } from "@/domain/access";
import { getDb } from "./db";
import { sameSecret } from "./passwords";
import { adminConfig, normalizeEmail, userRepository, UserError } from "./userRepository";

/**
 * Login sessions. The browser keeps a random token in an http-only cookie; the database keeps only its SHA-256, so a
 * leaked database cannot be used to log in. The superadmin's session is user id 0.
 */
export const SESSION_COOKIE = "dbd_session";
const SESSION_DAYS = 30;

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export const sessionRepository = {
  create(userId: number): string {
    const token = randomBytes(32).toString("base64url");
    const t = Date.now();
    getDb()
      .prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .run(tokenHash(token), userId, new Date(t).toISOString(), new Date(t + SESSION_DAYS * 86400_000).toISOString());
    // Housekeeping: forget expired sessions now and then.
    getDb().prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date(t).toISOString());
    return token;
  },

  userIdOf(token: string): number | null {
    const r = getDb().prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?").get(tokenHash(token)) as { user_id: number; expires_at: string } | undefined;
    if (!r || r.expires_at < new Date().toISOString()) return null;
    return r.user_id;
  },

  delete(token: string): void {
    getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash(token));
  },

  /** Logs the user out everywhere (except the session `keep`, when given). */
  deleteForUser(userId: number, keep?: string): void {
    if (keep) getDb().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").run(userId, tokenHash(keep));
    else getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  },
};

/** The user a session token belongs to (null: no / expired session, deleted user, or the superadmin no longer configured). */
export function userOfToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const id = sessionRepository.userIdOf(token);
  if (id === null) return null;
  if (id === ADMIN_ID) {
    const admin = adminConfig();
    return admin ? { id: ADMIN_ID, name: admin.name, email: admin.email, isAdmin: true } : null;
  }
  const u = userRepository.get(id);
  return u ? { id: u.id, name: u.name, email: u.email, isAdmin: false } : null;
}

/** The logged-in user of the current request (pages and route handlers), or null. */
export async function currentUser(): Promise<SessionUser | null> {
  return userOfToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function currentToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** What permission checks need to know about a user (null = not logged in). */
export function viewerOf(user: SessionUser | null): Viewer | null {
  if (!user) return null;
  return { id: user.id, isAdmin: user.isAdmin, groupIds: user.isAdmin ? [] : userRepository.groupIdsOf(user.id) };
}

/** Checks login credentials: the superadmin from the env first, then the users table. Returns the user id or null. */
export function authenticate(email: unknown, password: unknown): number | null {
  const admin = adminConfig();
  if (admin && normalizeEmail(email) === normalizeEmail(admin.email)) {
    return typeof password === "string" && sameSecret(password, admin.password) ? ADMIN_ID : null;
  }
  return userRepository.authenticate(email, password)?.id ?? null;
}

/** Starts a session for the user and sets the cookie (route handlers only). */
export async function startSession(userId: number): Promise<void> {
  const token = sessionRepository.create(userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) sessionRepository.delete(token);
  jar.delete(SESSION_COOKIE);
}

// ---- Route handler helpers ----

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function requireUser(): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Please log in.");
  return u;
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (!u.isAdmin) throw new HttpError(403, "Only the super admin can do this.");
  return u;
}

/** Runs a route handler body, turning thrown HttpError / UserError (and friends with a `status`) into JSON errors. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError || e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
