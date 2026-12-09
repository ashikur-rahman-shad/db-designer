import { NextResponse } from "next/server";
import { normalizeEntries, type NodeType } from "@/domain/access";
import { accessRepository } from "@/server/accessRepository";
import { handle, HttpError } from "@/server/auth";
import { requireAccess } from "@/server/guards";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ type: string; id: string }> };

const nodeType = (t: string): NodeType => {
  if (t !== "folder" && t !== "design") throw new HttpError(404, "Not found.");
  return t;
};

/** The item's sharing settings (owner only). */
export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const { type, id } = await params;
    const t = nodeType(type);
    await requireAccess(t, id, "owner");
    return NextResponse.json(accessRepository.sharing(t, id));
  });
}

/** `{ own: AclEntry[] | null }`: grants of its own ([] = private), or null to inherit from its folder again. Owner only. */
export async function PUT(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { type, id } = await params;
    const t = nodeType(type);
    await requireAccess(t, id, "owner");
    const body = await req.json().catch(() => ({}));
    accessRepository.setConfig(t, id, body.own === null ? null : normalizeEntries(body.own));
    return NextResponse.json(accessRepository.sharing(t, id));
  });
}
