import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { requireAccess } from "@/server/guards";
import { runQuery, SimulationError } from "@/server/simulation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Run SQL (`{ sql }`, one or more statements) against the design's simulation database. Needs edit access. */
export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "edit");
    const body = await req.json().catch(() => ({}));
    if (typeof body?.sql !== "string") return NextResponse.json({ error: "Expected { sql }." }, { status: 400 });
    try {
      return NextResponse.json(runQuery(id, body.sql));
    } catch (e) {
      const status = e instanceof SimulationError ? e.status : 500;
      return NextResponse.json({ error: (e as Error).message }, { status });
    }
  });
}
