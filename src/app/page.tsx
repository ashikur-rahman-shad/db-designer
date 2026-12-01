import { cookies } from "next/headers";
import { DesignListTemplate } from "@/components/templates/DesignListTemplate";
import { DEFAULT_VIEW_OPTIONS } from "@/domain/viewOptions";
import { HOME_PREFS_COOKIE, parseHomePrefsCookie } from "@/lib/homePrefs";
import { designRepository } from "@/server/designRepository";
import { folderRepository } from "@/server/folderRepository";
import { settingsRepository } from "@/server/settingsRepository";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Layout prefs (grid / list / tree, explorer, current folder) come from a cookie so the first render already matches.
  const prefs = parseHomePrefsCookie((await cookies()).get(HOME_PREFS_COOKIE)?.value);
  return (
    <DesignListTemplate
      initial={designRepository.list()}
      initialTree={folderRepository.tree()}
      initialPrefs={prefs}
      viewOptions={settingsRepository.getViewOptions() ?? DEFAULT_VIEW_OPTIONS}
    />
  );
}
