import { NextResponse } from "next/server";
import { handle, requireAdmin } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return NextResponse.json(userRepository.groups());
  });
}

/** Creates a group: `{ name, description?, memberIds? }`. Super admin only. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireAdmin();
    const body = await req.json().catch(() => ({}));
    const g = userRepository.createGroup(body.name, body.description);
    return NextResponse.json(Array.isArray(body.memberIds) ? userRepository.setMembers(g.id, body.memberIds) : g, { status: 201 });
  });
}
