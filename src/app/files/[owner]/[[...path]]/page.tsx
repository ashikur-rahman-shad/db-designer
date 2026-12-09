import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { EditorPage } from "@/app/_editor/EditorPage";
import { DesignListTemplate } from "@/components/templates/DesignListTemplate";
import { NoAccessTemplate } from "@/components/templates/NoAccessTemplate";
import { ADMIN_ID, resolveSegments } from "@/domain/access";
import { DEFAULT_VIEW_OPTIONS } from "@/domain/viewOptions";
import { HOME_PREFS_COOKIE, parseHomePrefsCookie } from "@/lib/homePrefs";
import { accessRepository } from "@/server/accessRepository";
import { currentUser, viewerOf } from "@/server/auth";
import { designRepository } from "@/server/designRepository";
import { folderRepository } from "@/server/folderRepository";
import { settingsRepository } from "@/server/settingsRepository";
import { userRepository } from "@/server/userRepository";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ owner: string; path?: string[] }>;
  searchParams: Promise<{ version?: string }>;
};

/**
 * /files/<owner id>/<folder>/<sub folder>/…: a user's folder tree in the address. The last segment may also be a
 * design, which opens the editor. Everyone sees only what they may open; anything else shows the permission page.
 */
export default async function FilesPage({ params, searchParams }: Props) {
  const { owner, path = [] } = await params;
  const ownerId = Number(owner);
  if (!/^\d+$/.test(owner) || (ownerId !== ADMIN_ID && !userRepository.get(ownerId))) notFound();
  const user = await currentUser();
  const viewer = viewerOf(user);
  const here = `/files/${owner}${path.map((p) => `/${p}`).join("")}`;

  const tree = folderRepository.tree(ownerId);
  const target = resolveSegments(tree.folders, designRepository.list(ownerId), tree.placements, path);
  if (!target) notFound();
  if (target.kind === "design") return EditorPage({ id: target.id, version: (await searchParams).version, user, viewer, path: here });

  const files = accessRepository.files(viewer, ownerId);
  const isOwner = !!user && (user.isAdmin || user.id === ownerId);
  const allowed = target.kind === "folder"
    ? !!files.access[`folder:${target.id}`]
    : isOwner || files.folders.length > 0 || files.designs.length > 0;
  if (!allowed) return <NoAccessTemplate loggedIn={!!user} next={here} />;

  // Layout prefs (grid / list / tree, explorer, folded folders) come from a cookie so the first render already matches.
  const prefs = parseHomePrefsCookie((await cookies()).get(HOME_PREFS_COOKIE)?.value);
  return (
    <DesignListTemplate
      key={ownerId}
      files={files}
      user={user}
      initialPrefs={prefs}
      viewOptions={(user && settingsRepository.getViewOptions(user.id)) ?? DEFAULT_VIEW_OPTIONS}
    />
  );
}
