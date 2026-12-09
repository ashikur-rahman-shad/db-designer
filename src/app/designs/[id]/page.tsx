import { notFound, redirect } from "next/navigation";
import { NoAccessTemplate } from "@/components/templates/NoAccessTemplate";
import { designHref } from "@/domain/access";
import { accessRepository } from "@/server/accessRepository";
import { currentUser, viewerOf } from "@/server/auth";
import { designRepository } from "@/server/designRepository";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
};

/** Old-style /designs/<id> links (and ?version=N) go to the design's place in its owner's tree. */
export default async function DesignRedirect({ params, searchParams }: Props) {
  const { id } = await params;
  const { version } = await searchParams;
  const design = designRepository.get(id);
  if (!design) notFound();
  const user = await currentUser();
  const viewer = viewerOf(user);
  if (!accessRepository.accessTo(viewer, "design", id)) return <NoAccessTemplate loggedIn={!!user} next={`/designs/${id}`} />;
  const files = accessRepository.files(viewer, designRepository.ownerOf(id)!);
  const href = designHref(files.owner.id, files.folders, files.placements, design);
  redirect(version !== undefined ? `${href}?version=${encodeURIComponent(version)}` : href);
}
