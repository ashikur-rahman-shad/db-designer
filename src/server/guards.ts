import type { Access, NodeType, SessionUser, Viewer } from "@/domain/access";
import { accessRepository } from "./accessRepository";
import { currentUser, viewerOf } from "./auth";

/** The current user and their permission profile (both null when not logged in). */
export async function who(): Promise<{ user: SessionUser | null; viewer: Viewer | null }> {
  const user = await currentUser();
  return { user, viewer: viewerOf(user) };
}

/**
 * Throws an HttpError (404 / 401 / 403) unless the current user has at least `need` on the item. For route handlers
 * wrapped in `handle()`.
 */
export async function requireAccess(type: NodeType, id: string, need: Access) {
  const { user, viewer } = await who();
  return { user, viewer, ...accessRepository.require(viewer, type, id, need) };
}

/** Whose files a new top-level item goes into: the user's own, or — for the super admin only — `requested` when given. */
export function adminTarget(user: SessionUser, requested: unknown): number {
  const n = Number(requested);
  return user.isAdmin && requested !== undefined && requested !== null && Number.isInteger(n) && n >= 0 ? n : user.id;
}
