import { NextResponse } from "next/server";
import { ADMIN_ID } from "@/domain/access";
import { handle, HttpError, requireAdmin, sessionRepository } from "@/server/auth";
import { moveSimulations } from "@/server/simulation";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const userId = async (params: Ctx["params"]) => {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0 || !userRepository.get(id)) throw new HttpError(404, "User not found.");
  return id;
};

/** `{ password }` sets a new password for the user (and logs them out everywhere); `{ groupIds }` sets their groups. */
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    const id = await userId(params);
    const body = await req.json().catch(() => ({}));
    if ("password" in body) {
      userRepository.setPassword(id, body.password);
      sessionRepository.deleteForUser(id);
    }
    if (Array.isArray(body.groupIds)) {
      const wanted = new Set(body.groupIds.map(Number));
      for (const g of userRepository.groups()) {
        const has = g.memberIds.includes(id);
        if (wanted.has(g.id) !== has) userRepository.setMembers(g.id, has ? g.memberIds.filter((m) => m !== id) : [...g.memberIds, id]);
      }
    }
    return NextResponse.json(userRepository.get(id));
  });
}

/** Deletes the user. Their folders and designs (and simulation files) pass to the super admin. */
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    const id = await userId(params);
    userRepository.delete(id);
    try { moveSimulations(id, ADMIN_ID); } catch (e) { console.warn(`[admin] Could not move the simulation files of user ${id}:`, e); }
    return new NextResponse(null, { status: 204 });
  });
}
