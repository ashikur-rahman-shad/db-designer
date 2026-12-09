import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { requireAccess } from "@/server/guards";
import { versionRepository } from "@/server/versionRepository";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "view");
    return NextResponse.json(versionRepository.list(id));
  });
}

/** Save the design's current state as a new version (version number = previous + 1). Needs edit access. */
export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "edit");
    const body = await req.json().catch(() => ({}));
    const v = versionRepository.create(id, typeof body.note === "string" ? body.note : "");
    return v ? NextResponse.json(v, { status: 201 }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  });
}
