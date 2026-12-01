import { NextResponse } from "next/server";
import { designRepository } from "@/server/designRepository";
import { folderRepository } from "@/server/folderRepository";

export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const copy = designRepository.duplicate(id);
  const folderId = copy && folderRepository.folderOfDesign(id);
  if (copy && folderId) folderRepository.placeDesign(copy.id, folderId); // the copy goes next to the original
  return copy ? NextResponse.json(copy, { status: 201 }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
