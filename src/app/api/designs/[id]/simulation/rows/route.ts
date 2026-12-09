import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { requireAccess } from "@/server/guards";
import { insertRow, readRows, SimulationError } from "@/server/simulation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const fail = (e: unknown) =>
  NextResponse.json({ error: (e as Error).message }, { status: e instanceof SimulationError ? e.status : 500 });

/** One page of a simulation table: `?table=<name>&page=<0-based>&size=<rows>`. The simulation needs edit access. */
export async function GET(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "edit");
    const q = new URL(req.url).searchParams;
    const table = q.get("table");
    if (!table) return NextResponse.json({ error: "Expected ?table=" }, { status: 400 });
    try {
      return NextResponse.json(readRows(id, table, Number(q.get("page") ?? 0), Number(q.get("size") ?? 50)));
    } catch (e) { return fail(e); }
  });
}

/** Insert a row: `{ table, values: { column: value | null } }` (left-out columns get their default). */
export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "edit");
    const body = await req.json().catch(() => ({}));
    const values = body?.values;
    const valid = values && typeof values === "object" && Object.values(values).every((v) => v === null || typeof v === "string");
    if (typeof body?.table !== "string" || !valid) return NextResponse.json({ error: "Expected { table, values }." }, { status: 400 });
    try {
      return NextResponse.json(insertRow(id, body.table, values), { status: 201 });
    } catch (e) { return fail(e); }
  });
}
