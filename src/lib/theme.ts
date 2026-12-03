"use client";
import { useEffect, useState } from "react";

import { DEFAULT_THEME, THEME_COOKIE, type Theme } from "./themeBoot";

export { THEMES, THEME_COOKIE, type Theme } from "./themeBoot";

const prefersDark = () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
const resolveDark = (t: Theme) => t === "dark" || (t === "system" && prefersDark());

function readTheme(): Theme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const m = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark|system)`));
  return (m?.[1] as Theme | undefined) ?? DEFAULT_THEME;
}

function apply(t: Theme) {
  const el = document.documentElement;
  const dark = resolveDark(t);
  el.classList.toggle("dark", dark);
  el.dataset.theme = t;
  el.style.colorScheme = dark ? "dark" : "light";
}

/** Current theme and a setter. Changing it applies at once, saves the cookie, and tells other open tabs. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(DEFAULT_THEME);
  useEffect(() => {
    setThemeState(readTheme());
    // "System" follows OS changes live; other tabs pick up a change made here.
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onOs = () => apply(readTheme());
    const ch = "BroadcastChannel" in window ? new BroadcastChannel("dbd-theme") : null;
    if (ch) ch.onmessage = () => { const t = readTheme(); setThemeState(t); apply(t); };
    mq.addEventListener("change", onOs);
    return () => { mq.removeEventListener("change", onOs); ch?.close(); };
  }, []);
  const setTheme = (t: Theme) => {
    document.cookie = `${THEME_COOKIE}=${t}; Path=/; Max-Age=31536000; SameSite=Lax`;
    apply(t);
    setThemeState(t);
    if ("BroadcastChannel" in window) { const ch = new BroadcastChannel("dbd-theme"); ch.postMessage(t); ch.close(); }
  };
  return [theme, setTheme];
}
