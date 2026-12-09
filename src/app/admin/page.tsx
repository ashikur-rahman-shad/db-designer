import { redirect } from "next/navigation";
import { AdminTemplate } from "@/components/templates/AdminTemplate";
import { NoAccessTemplate } from "@/components/templates/NoAccessTemplate";
import { PageShell } from "@/components/templates/PageShell";
import { currentUser } from "@/server/auth";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · DB Designer" };

/** Super admin only: users and user groups. */
export default async function AdminPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.isAdmin) return <NoAccessTemplate loggedIn next="/admin" />;
  return (
    <PageShell user={user} title="Users & groups">
      <AdminTemplate initialUsers={userRepository.list()} initialGroups={userRepository.groups()} />
    </PageShell>
  );
}
