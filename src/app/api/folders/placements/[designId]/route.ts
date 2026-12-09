import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { FolderError, folderRepository } from "@/server/folderRepository";
import { requireAccess } from "@/server/guards";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ designId: string }> };

/**
 * Place a design in a folder. Body: `{ folderId }` (null = top level). Only the folder tree changes, never the design.
 * Owner only, and only within the owner's own files.
 */
export async function PUT(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { designId } = await params;
    await requireAccess("design", designId, "owner");
    const body = await req.json().catch(() => ({}));
    try {
      return folderRepository.placeDesign(designId, body.folderId ?? null)
        ? new NextResponse(null, { status: 204 })
        : NextResponse.json({ error: "Design not found" }, { status: 404 });
    } catch (e) {
      if (e instanceof FolderError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  });
}
