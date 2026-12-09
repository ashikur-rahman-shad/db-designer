import { notFound } from "next/navigation";
import { EditorTemplate } from "@/components/templates/EditorTemplate";
import { NoAccessTemplate } from "@/components/templates/NoAccessTemplate";
import { designHref, folderHref, type SessionUser, type Viewer } from "@/domain/access";
import type { Design } from "@/domain/types";
import { DEFAULT_VIEW_OPTIONS } from "@/domain/viewOptions";
import { accessRepository } from "@/server/accessRepository";
import { designRepository } from "@/server/designRepository";
import { settingsRepository } from "@/server/settingsRepository";
import { versionRepository } from "@/server/versionRepository";

/**
 * The editor for one design, as the current user may use it: view-only access opens it read-only; no access shows the
 * permission page. `version` (from `?version=N`) opens that saved version, read-only.
 */
export function EditorPage({
  id, version, user, viewer, path,
}: { id: string; version?: string; user: SessionUser | null; viewer: Viewer | null; /** The address asked for. */ path: string }) {
  const design = designRepository.get(id);
  if (!design) notFound();
  const access = accessRepository.accessTo(viewer, "design", id);
  if (!access) return <NoAccessTemplate loggedIn={!!user} next={path} />;

  // Addresses as this viewer sees the tree (folders they cannot open are left out of them).
  const files = accessRepository.files(viewer, designRepository.ownerOf(id)!);
  const ownerId = files.owner.id;
  const placement = files.placements[id] ?? null;
  const links = {
    self: designHref(ownerId, files.folders, files.placements, design),
    back: user || placement ? folderHref(ownerId, files.folders, placement) : "/",
  };
  const versionInfo = versionRepository.info(id);
  const viewOptions = (user && settingsRepository.getViewOptions(user.id)) ?? DEFAULT_VIEW_OPTIONS;
  const common = { versionInfo, viewOptions, access, links, user, owner: files.owner };

  if (version !== undefined) {
    const n = Number(version);
    const v = Number.isInteger(n) ? versionRepository.get(id, n) : null;
    if (!v) notFound();
    const shown: Design = { ...design, name: v.name, shortDescription: v.shortDescription, longDescription: v.longDescription, data: v.data };
    return <EditorTemplate key={`${id}:v${n}`} design={shown} viewing={{ version: n, createdAt: v.createdAt, note: v.note }} {...common} />;
  }
  return <EditorTemplate key={`${id}:latest`} design={design} {...common} />;
}
