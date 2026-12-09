import { NextResponse } from "next/server";
import { accessRepository } from "@/server/accessRepository";
import { handle, requireUser, viewerOf } from "@/server/auth";

export const dynamic = "force-dynamic";

/** Folders and designs other people shared with the current user (by name or through a group). */
export async function GET() {
  return handle(async () => NextResponse.json(accessRepository.sharedWith(viewerOf(await requireUser())!)));
}
