import { NextResponse } from "next/server";
import { normalizeDesignData } from "@/domain/factory";
import { designRepository } from "@/server/designRepository";
import { deleteSimulation } from "@/server/simulation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const d = designRepository.get((await params).id);
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const body = await req.json();
  const d = designRepository.update((await params).id, {
    name: body.name,
    shortDescription: body.shortDescription,
    longDescription: body.longDescription,
    data: body.data ? normalizeDesignData(body.data) : undefined,
  });
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_: Request, { params }: Ctx) {
  const { id } = await params;
  if (!designRepository.delete(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Its simulation database goes with it.
  try { deleteSimulation(id); } catch { /* no simulation / invalid id: nothing to remove */ }
  return new NextResponse(null, { status: 204 });
}
