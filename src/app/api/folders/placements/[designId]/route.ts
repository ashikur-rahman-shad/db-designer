import { NextResponse } from "next/server";
import { FolderError, folderRepository } from "@/server/folderRepository";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ designId: string }> };

/** Place a design in a folder. Body: `{ folderId }` (null = top level). Only the folder tree changes, never the design. */
export async function PUT(req: Request, { params }: Ctx) {
  const body = await req.json().catch(() => ({}));
  try {
    return folderRepository.placeDesign((await params).designId, body.folderId ?? null)
      ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ error: "Design not found" }, { status: 404 });
  } catch (e) {
    if (e instanceof FolderError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
