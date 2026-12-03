/** Theme constants shared by the server layout (boot script) and the client hook (lib/theme.ts). No "use client". */
/** The colour theme: light, dark, or follow the operating system. Remembered per browser (cookie). */
export type Theme = "light" | "dark" | "system";
export const THEMES: { id: Theme; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System (follow OS)" },
];
export const THEME_COOKIE = "dbd_theme";
export const DEFAULT_THEME: Theme = "light";

/**
 * Runs in <head> before the page paints (see app/layout.tsx), so the first frame already has the right theme: no flash.
 * Kept dependency-free and tiny; mirrors `resolveDark` below.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark|system)/);var t=m?m[1]:"${DEFAULT_THEME}";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.dataset.theme=t;e.style.colorScheme=d?"dark":"light";}catch(_){}})();`;

