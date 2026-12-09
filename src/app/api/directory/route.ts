import { NextResponse } from "next/server";
import { handle, requireUser } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";

/** Users and groups to share with (for logged-in users): `{ users: [{ id, name, email }], groups: [{ id, name, description }] }`. */
export async function GET() {
  return handle(async () => {
    await requireUser();
    return NextResponse.json({
      users: userRepository.list().map((u) => ({ id: u.id, name: u.name, email: u.email })),
      groups: userRepository.groups().map((g) => ({ id: g.id, name: g.name, description: g.description, memberIds: [] })),
    });
  });
}
