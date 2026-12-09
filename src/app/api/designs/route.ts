import { NextResponse } from "next/server";
import { normalizeDesignData } from "@/domain/factory";
import { handle, requireUser } from "@/server/auth";
import { designRepository } from "@/server/designRepository";
import { folderRepository } from "@/server/folderRepository";
import { adminTarget, requireAccess } from "@/server/guards";

export const dynamic = "force-dynamic";

/** The logged-in user's own designs. */
export async function GET() {
  return handle(async () => NextResponse.json(designRepository.list((await requireUser()).id)));
}

/**
 * Creates a design. With `folderId` it goes into that folder and belongs to the folder's owner (only the owner may add
 * to a folder); without, it goes to the top of the user's own files.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    const folderId = typeof body.folderId === "string" && body.folderId ? body.folderId : null;
    // The super admin may also create at the top of someone else's files (`ownerId`).
    const ownerId = folderId ? (await requireAccess("folder", folderId, "owner")).ownerId : adminTarget(user, body.ownerId);
    const design = designRepository.create({
      name: body.name,
      shortDescription: body.shortDescription,
      longDescription: body.longDescription,
      data: body.data ? normalizeDesignData(body.data) : undefined,
      ownerId,
    });
    if (folderId) folderRepository.placeDesign(design.id, folderId);
    return NextResponse.json(design, { status: 201 });
  });
}
