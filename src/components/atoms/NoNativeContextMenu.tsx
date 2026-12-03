"use client";
import { useEffect } from "react";

/**
 * Turns the browser's own right-click menu off for the whole app. Right-click is the app's own gesture here (the
 * canvas menu, the home page's item menus, editing a row in the table view), so the native menu would only ever get
 * in the way — and where the app defines nothing, a right-click should simply do what a click does, not open a list
 * of browser commands.
 *
 * Text fields keep the native menu: it is the only way to paste, correct a word or pick a spelling with the mouse.
 * Handlers that call `preventDefault` themselves are unaffected (this one runs after them and does the same thing).
 */
export function NoNativeContextMenu() {
  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
    };
    document.addEventListener("contextmenu", onMenu);
    return () => document.removeEventListener("contextmenu", onMenu);
  }, []);
  return null;
}
