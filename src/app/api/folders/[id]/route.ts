import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { FolderError, folderRepository } from "@/server/folderRepository";
import { requireAccess } from "@/server/guards";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/**
 * Body: any of `{ name }` (rename), `{ description }`, `{ parentId }` (move; null = top level). Renaming needs edit
 * access; moving is for the owner, and only within the owner's own files.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    await requireAccess("folder", id, "parentId" in body ? "owner" : "edit");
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
  });
}

/** Removes the folder only; what it held moves up one level. Owner only. */
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("folder", id, "owner");
    return folderRepository.delete(id)
      ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ error: "Not found" }, { status: 404 });
  });
}
