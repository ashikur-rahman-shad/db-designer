"use client";
import { THEMES, useResolvedDark, useTheme, type Theme } from "@/lib/theme";

/** One icon per theme: day, night, and "whatever the system says". */
const ICON: Record<Theme, React.ReactNode> = {
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  dark: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />,
  system: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M9 21h6m-3-4v4" /></>,
};

/**
 * The three themes as a switch in the top bars: day, night, follow the system. Icons only — the menus carry the same
 * three with their names, so nothing here is the only way to read or change the theme.
 *
 * `className` says when the bar has room for it.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useTheme();
  // What "system" currently resolves to, so its tooltip can say which side the user would get.
  const dark = useResolvedDark();
  return (
    <div role="radiogroup" aria-label="Theme" className={`shrink-0 items-center rounded-full bg-slate-100 p-0.5 ${className}`}>
      {THEMES.map((t) => {
        const on = theme === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t.label}
            title={t.id === "system" ? `System (now ${dark ? "dark" : "light"})` : t.label}
            onClick={() => !on && setTheme(t.id)}
            className={`rounded-full p-1 transition-colors ${on ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICON[t.id]}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
