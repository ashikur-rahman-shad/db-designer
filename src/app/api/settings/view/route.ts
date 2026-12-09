import { NextResponse } from "next/server";
import { DEFAULT_VIEW_OPTIONS } from "@/domain/viewOptions";
import { currentUser, handle, requireUser } from "@/server/auth";
import { settingsRepository } from "@/server/settingsRepository";

export const dynamic = "force-dynamic";

/** The user's diagram settings (defaults when not logged in or never changed). */
export async function GET() {
  const user = await currentUser();
  return NextResponse.json((user && settingsRepository.getViewOptions(user.id)) ?? DEFAULT_VIEW_OPTIONS);
}

export async function PUT(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    const body = await req.json().catch(() => ({}));
    return NextResponse.json(settingsRepository.setViewOptions(body, user.id));
  });
}
