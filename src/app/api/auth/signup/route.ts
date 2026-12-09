import { NextResponse } from "next/server";
import { handle, startSession } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";

/** `{ name, email, password }` → creates the account (no email verification) and logs it in. */
export async function POST(req: Request) {
  return handle(async () => {
    const body = await req.json().catch(() => ({}));
    const user = userRepository.create({ name: body.name, email: body.email, password: body.password });
    await startSession(user.id);
    return NextResponse.json({ id: user.id, name: user.name, email: user.email }, { status: 201 });
  });
}
