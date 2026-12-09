import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { requireAccess } from "@/server/guards";
import { versionRepository } from "@/server/versionRepository";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; version: string }> };

/** Replace the latest edit state with a saved version (history is kept untouched). Needs edit access. */
export async function POST(_: Request, { params }: Ctx) {
  return handle(async () => {
    const { id, version } = await params;
    await requireAccess("design", id, "edit");
    const d = versionRepository.restore(id, Number(version));
    return d
      ? NextResponse.json({ design: d, versionInfo: versionRepository.info(id) })
      : NextResponse.json({ error: "Not found" }, { status: 404 });
  });
}
