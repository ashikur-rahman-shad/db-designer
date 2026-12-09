import { NextResponse } from "next/server";
import { authenticate, handle, startSession } from "@/server/auth";

export const dynamic = "force-dynamic";

/** `{ email, password }` → starts a session (cookie). The superadmin logs in with ADMIN_EMAIL / ADMIN_PASSWORD. */
export async function POST(req: Request) {
  return handle(async () => {
    const body = await req.json().catch(() => ({}));
    const id = authenticate(body.email, body.password);
    if (id === null) return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
    await startSession(id);
    return NextResponse.json({ id });
  });
}
