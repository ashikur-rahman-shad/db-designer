import { NextResponse } from "next/server";
import { normalizeDesignData } from "@/domain/factory";
import { designRepository } from "@/server/designRepository";
import { folderRepository } from "@/server/folderRepository";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(designRepository.list());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const design = designRepository.create({
    name: body.name,
    shortDescription: body.shortDescription,
    longDescription: body.longDescription,
    data: body.data ? normalizeDesignData(body.data) : undefined,
  });
  // Optional `folderId`: also place the new design in that folder of the tree (ignored if the folder is gone).
  if (typeof body.folderId === "string" && folderRepository.get(body.folderId)) folderRepository.placeDesign(design.id, body.folderId);
  return NextResponse.json(design, { status: 201 });
}
