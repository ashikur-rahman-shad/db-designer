import { NextResponse } from "next/server";
import { currentToken, handle, HttpError, requireUser, sessionRepository } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";

/**
 * Change your own password: `{ currentPassword, newPassword }`. Other sessions of the account are logged out. The
 * superadmin's password is ADMIN_PASSWORD in the env and cannot be changed here.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (user.isAdmin) throw new HttpError(400, "The super admin's password is set by ADMIN_PASSWORD in the server's environment.");
    const body = await req.json().catch(() => ({}));
    if (!userRepository.checkPassword(user.id, body.currentPassword)) throw new HttpError(400, "The current password is wrong.");
    userRepository.setPassword(user.id, body.newPassword);
    sessionRepository.deleteForUser(user.id, await currentToken());
    return new NextResponse(null, { status: 204 });
  });
}
