import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** Password hashing with Node's scrypt (no extra dependency). Stored as `scrypt$<N>$<salt b64>$<hash b64>`. */
const N = 16384;
const KEY_LENGTH = 64;
export const MIN_PASSWORD_LENGTH = 8;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LENGTH, { N });
  return `scrypt$${N}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, n, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(password, Buffer.from(salt, "base64"), expected.length, { N: Number(n) || N });
  return timingSafeEqual(actual, expected);
}

/** Compares two strings in constant time (for the superadmin password from the env). */
export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A reason the password cannot be used, or null. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) return `The password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > 200) return "The password is too long.";
  return null;
}
