import { NextResponse } from "next/server";
import { folderRepository } from "@/server/folderRepository";

export const dynamic = "force-dynamic";

/** The whole folder tree: `{ folders, placements }` (placements: designId → folderId). */
export function GET() {
  return NextResponse.json(folderRepository.tree());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const folder = folderRepository.create(String(body.name ?? ""), body.parentId ?? null, typeof body.description === "string" ? body.description : "");
  return NextResponse.json(folder, { status: 201 });
}
