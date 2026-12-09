import { NextResponse } from "next/server";
import { handle, HttpError } from "@/server/auth";
import { designRepository } from "@/server/designRepository";
import { folderRepository } from "@/server/folderRepository";
import { requireAccess } from "@/server/guards";

export const dynamic = "force-dynamic";

/**
 * Copies a design. The owner's copy goes next to the original; anyone else who may view it gets a copy of their own,
 * at the top of their files.
 */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params;
    const { user, access, ownerId } = await requireAccess("design", id, "view");
    if (!user) throw new HttpError(401, "Log in to make a copy.");
    const mine = access === "owner";
    const copy = designRepository.duplicate(id, mine ? ownerId : user.id);
    if (!copy) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const folderId = mine ? folderRepository.folderOfDesign(id) : null;
    if (folderId) folderRepository.placeDesign(copy.id, folderId);
    return NextResponse.json(copy, { status: 201 });
  });
}
