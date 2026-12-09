import { NextResponse } from "next/server";
import { handle, requireUser } from "@/server/auth";
import { folderRepository } from "@/server/folderRepository";
import { adminTarget, requireAccess } from "@/server/guards";

export const dynamic = "force-dynamic";

/** The logged-in user's own folder tree: `{ folders, placements }` (placements: designId → folderId). */
export async function GET() {
  return handle(async () => NextResponse.json(folderRepository.tree((await requireUser()).id)));
}

/** Creates a folder at the top of the user's files, or inside `parentId` (owner only; it then belongs to that owner). */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    const parentId = typeof body.parentId === "string" && body.parentId ? body.parentId : null;
    if (parentId) await requireAccess("folder", parentId, "owner");
    // The super admin may also create at the top of someone else's files (`ownerId`).
    const folder = folderRepository.create(String(body.name ?? ""), parentId, typeof body.description === "string" ? body.description : "", adminTarget(user, body.ownerId));
    return NextResponse.json(folder, { status: 201 });
  });
}
