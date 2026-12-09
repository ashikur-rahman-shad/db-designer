import Link from "next/link";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/templates/PageShell";
import { designHref, folderHref } from "@/domain/access";
import { accessRepository } from "@/server/accessRepository";
import { currentUser, viewerOf } from "@/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared with me · DB Designer" };

/** Folders and designs others shared with you by name or through one of your groups. */
export default async function SharedPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/shared");
  const viewer = viewerOf(user)!;
  const items = accessRepository.sharedWith(viewer);
  // Addresses as this user sees each owner's tree.
  const trees = new Map<number, ReturnType<typeof accessRepository.files>>();
  const tree = (owner: number) => trees.get(owner) ?? trees.set(owner, accessRepository.files(viewer, owner)).get(owner)!;
  const href = (i: (typeof items)[number]) => {
    const t = tree(i.ownerId);
    return i.nodeType === "folder" ? folderHref(i.ownerId, t.folders, i.id) : designHref(i.ownerId, t.folders, t.placements, i);
  };
  return (
    <PageShell user={user} title="Shared with me">
      {items.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Nothing has been shared with you by name or through a group yet. Items shared with every logged-in user or made
          public open from their links.
        </p>
      ) : (
        <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Owner</th><th className="px-3 py-2">Access</th><th className="hidden px-3 py-2 sm:table-cell">Updated</th></tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={`${i.nodeType}:${i.id}`} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2">
                  <Link href={href(i)} className="font-medium text-slate-900 hover:text-blue-700">
                    <span className="mr-1.5" aria-hidden>{i.nodeType === "folder" ? "📁" : "🗄️"}</span>{i.name}
                  </Link>
                </td>
                <td className="px-3 py-2 text-slate-600">{i.ownerName}</td>
                <td className="px-3 py-2 text-slate-600">{i.access === "edit" ? "Can edit" : i.access === "owner" ? "Full" : "Can view"}</td>
                <td className="hidden px-3 py-2 text-slate-500 sm:table-cell">{new Date(i.updatedAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PageShell>
  );
}
