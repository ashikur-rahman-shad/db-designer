import type { DesignSort } from "@/domain/folderTree";

/** How the home page lists designs. */
export type HomeLayout = "grid" | "list" | "tree";

/**
 * Home page layout preferences, remembered in this browser: in localStorage and mirrored into a cookie, so the server
 * renders the page with the chosen layout right away (no flash of the default layout on reload).
 */
export interface HomePrefs {
  layout: HomeLayout;
  sort: DesignSort;
  /** Folders before designs ("group by type"); off = folders and designs mixed in one sort order. */
  foldersFirst: boolean;
  /** The folder sidebar (explorer) is shown. */
  sidebar: boolean;
  sidebarWidth: number;
  /** The folder open in the main area (null = top level). */
  current: string | null;
  /** Folder ids collapsed in the trees (folders are open by default). */
  collapsed: string[];
}

export const HOME_PREFS_KEY = "dbd.home.prefs";
export const HOME_PREFS_COOKIE = "dbd_home_prefs";
/** Stay well under the ~4 KB per-cookie limit; past it the folded-folder list is left out of the cookie. */
const COOKIE_MAX = 3000;
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 520;

export const DEFAULT_HOME_PREFS: HomePrefs = { layout: "grid", sort: "updated", foldersFirst: true, sidebar: true, sidebarWidth: 260, current: null, collapsed: [] };

const LAYOUTS: HomeLayout[] = ["grid", "list", "tree"];
const SORTS: DesignSort[] = ["updated", "name", "tables", "created"];

/** Accepts anything (a parsed localStorage value) and returns valid prefs, falling back field by field. */
export function normalizeHomePrefs(v: unknown): HomePrefs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_HOME_PREFS;
  const w = typeof o.sidebarWidth === "number" && Number.isFinite(o.sidebarWidth) ? o.sidebarWidth : d.sidebarWidth;
  return {
    layout: LAYOUTS.includes(o.layout as HomeLayout) ? (o.layout as HomeLayout) : d.layout,
    sort: SORTS.includes(o.sort as DesignSort) ? (o.sort as DesignSort) : d.sort,
    foldersFirst: typeof o.foldersFirst === "boolean" ? o.foldersFirst : d.foldersFirst,
    sidebar: typeof o.sidebar === "boolean" ? o.sidebar : d.sidebar,
    sidebarWidth: Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w))),
    current: typeof o.current === "string" ? o.current : null,
    collapsed: Array.isArray(o.collapsed) ? o.collapsed.filter((x): x is string => typeof x === "string") : [],
  };
}

export function loadHomePrefs(): HomePrefs {
  try {
    const raw = localStorage.getItem(HOME_PREFS_KEY);
    if (raw) return normalizeHomePrefs(JSON.parse(raw));
    // Collapsed folders were stored on their own before the prefs object existed.
    const old = localStorage.getItem("dbd.home.collapsedFolders");
    return normalizeHomePrefs(old ? { collapsed: JSON.parse(old) } : {});
  } catch {
    return DEFAULT_HOME_PREFS;
  }
}

export function saveHomePrefs(p: HomePrefs) {
  try { localStorage.setItem(HOME_PREFS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
  try { document.cookie = homePrefsCookie(p); } catch { /* cookies unavailable */ }
}

/** The `document.cookie` assignment for these prefs (one year, whole site). */
export function homePrefsCookie(p: HomePrefs): string {
  let value = encodeURIComponent(JSON.stringify(p));
  if (value.length > COOKIE_MAX) value = encodeURIComponent(JSON.stringify({ ...p, collapsed: [] }));
  return `${HOME_PREFS_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** Prefs from the cookie value (server side), or null when there is no usable cookie. */
export function parseHomePrefsCookie(value: string | undefined): HomePrefs | null {
  if (!value) return null;
  try {
    return normalizeHomePrefs(JSON.parse(decodeURIComponent(value)));
  } catch {
    return null;
  }
}
