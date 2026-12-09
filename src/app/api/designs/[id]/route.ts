import { NextResponse } from "next/server";
import { normalizeDesignData } from "@/domain/factory";
import { handle } from "@/server/auth";
import { designRepository } from "@/server/designRepository";
import { requireAccess } from "@/server/guards";
import { deleteSimulation } from "@/server/simulation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "view");
    const d = designRepository.get(id);
    return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
  });
}

/** Saves the design (autosave, info). Needs edit access. */
export async function PUT(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "edit");
    const body = await req.json();
    const d = designRepository.update(id, {
      name: body.name,
      shortDescription: body.shortDescription,
      longDescription: body.longDescription,
      data: body.data ? normalizeDesignData(body.data) : undefined,
    });
    return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
  });
}

/** Deletes the design for good. Owner only. */
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    const { ownerId } = await requireAccess("design", id, "owner");
    if (!designRepository.delete(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    // Its simulation database goes with it.
    try { deleteSimulation(id, ownerId); } catch { /* no simulation / invalid id: nothing to remove */ }
    return new NextResponse(null, { status: 204 });
  });
}
