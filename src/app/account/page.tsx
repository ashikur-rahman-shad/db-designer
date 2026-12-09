import { redirect } from "next/navigation";
import { AccountTemplate } from "@/components/templates/AccountTemplate";
import { PageShell } from "@/components/templates/PageShell";
import { currentUser } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Account · DB Designer" };

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/account");
  return <PageShell user={user} title="Account"><AccountTemplate user={user} /></PageShell>;
}
