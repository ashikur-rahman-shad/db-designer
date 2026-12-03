import type { MenuEntry } from "@/components/molecules/MenuDropdown";
import { THEMES, type Theme } from "./themeBoot";

/** The "Theme" submenu (Light / Dark / System) shared by the home page and editor menus. */
export function themeMenu(theme: Theme, setTheme: (t: Theme) => void): MenuEntry {
  return { type: "submenu", label: "Theme", items: THEMES.map((t) => ({ label: t.label, checked: theme === t.id, onClick: () => setTheme(t.id) })) };
}
