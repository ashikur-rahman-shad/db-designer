import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/** Home: your own files, or the login page. */
export default async function HomePage() {
  const user = await currentUser();
  redirect(user ? `/files/${user.id}` : "/login");
}
