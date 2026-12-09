import { NextResponse } from "next/server";
import { handle, requireAdmin } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";

/** Every user with their group ids. Super admin only. */
export async function GET() {
  return handle(async () => {
    await requireAdmin();
    return NextResponse.json(userRepository.list());
  });
}

/** Creates a user: `{ name, email, password }`. Super admin only. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireAdmin();
    const body = await req.json().catch(() => ({}));
    return NextResponse.json(userRepository.create(body), { status: 201 });
  });
}
