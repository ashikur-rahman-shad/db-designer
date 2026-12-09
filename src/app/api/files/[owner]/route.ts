import { NextResponse } from "next/server";
import { accessRepository } from "@/server/accessRepository";
import { handle, HttpError } from "@/server/auth";
import { who } from "@/server/guards";

export const dynamic = "force-dynamic";

/** One owner's folders and designs, filtered to what the current user (or a visitor) may see. */
export async function GET(_: Request, { params }: { params: Promise<{ owner: string }> }) {
  return handle(async () => {
    const owner = Number((await params).owner);
    if (!Number.isInteger(owner) || owner < 0) throw new HttpError(404, "Not found.");
    const { viewer } = await who();
    return NextResponse.json(accessRepository.files(viewer, owner));
  });
}
