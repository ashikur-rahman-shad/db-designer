import { NextResponse } from "next/server";
import { FolderError, folderRepository } from "@/server/folderRepository";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Body: any of `{ name }` (rename), `{ description }`, `{ parentId }` (move; null = top level). */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    let f = folderRepository.get(id);
    if (f && typeof body.name === "string") f = folderRepository.rename(id, body.name);
    if (f && typeof body.description === "string") f = folderRepository.describe(id, body.description);
    if (f && "parentId" in body) f = folderRepository.move(id, body.parentId ?? null);
    return f ? NextResponse.json(f) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    if (e instanceof FolderError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}

/** Removes the folder only; what it held moves up one level. */
export async function DELETE(_: Request, { params }: Ctx) {
  return folderRepository.delete((await params).id)
    ? new NextResponse(null, { status: 204 })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
}
