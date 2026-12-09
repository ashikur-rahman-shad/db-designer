import { NextResponse } from "next/server";
import { handle, HttpError, requireAdmin } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Any of `{ name, description, memberIds }`. Only the super admin assigns people to groups. */
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    const id = Number((await params).id);
    const body = await req.json().catch(() => ({}));
    let g = userRepository.updateGroup(id, body);
    if (!g) throw new HttpError(404, "Group not found.");
    if (Array.isArray(body.memberIds)) g = userRepository.setMembers(id, body.memberIds);
    return NextResponse.json(g);
  });
}

/** Deletes the group and every grant made to it. */
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await requireAdmin();
    if (!userRepository.deleteGroup(Number((await params).id))) throw new HttpError(404, "Group not found.");
    return new NextResponse(null, { status: 204 });
  });
}
