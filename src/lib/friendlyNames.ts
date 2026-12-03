"use client";
import { useEffect, useState } from "react";

/** `customer_type` → `customer type`. Falls back to the real name when there would be nothing left. */
export const friendlyName = (name: string) => name.replace(/[_-]+/g, " ").trim() || name;

/**
 * A name split at its seams — after `_ - . / :` and at camelCase humps — so it can be wrapped there and nowhere
 * else. The separators stay with the part before them, the way a reader expects (`customer_` / `account_` / `number`).
 * One part back means there is no seam to wrap at.
 */
export const nameParts = (name: string): string[] => name.split(/(?<=[_\-./:])|(?<=[a-z0-9])(?=[A-Z])/);

const KEY = "dbd.friendlyNames";
/** Where the setting lived when it was the simulation panel's alone; read once so nobody loses their choice. */
const OLD_KEY = "dbd.simFriendlyNames";
const EVENT = "dbd-friendly-names";

function read(): boolean {
  try { return (localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY)) === "1"; } catch { return false; }
}

/**
 * "Friendly column names": show column names with spaces instead of underscores and hyphens, wherever a table's
 * columns are *read* (the Scenarios panel's steps and row preview, the simulation's rows). One preference for the
 * whole app, remembered in this browser and kept in step between the panels that offer the checkbox.
 *
 * It is a reading aid only: it never changes a name, and the real name stays available as the cell's tooltip.
 */
export function useFriendlyNames(): [boolean, (on: boolean) => void] {
  // Starts off and corrects itself after mount, so the server-rendered markup and the first client render agree.
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(read());
    const sync = () => setOn(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const set = (next: boolean) => {
    setOn(next);
    try { localStorage.setItem(KEY, next ? "1" : "0"); } catch { /* private mode etc. */ }
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}

/** The label function for a column name: `undefined`-free, so callers can pass it straight down. */
export const nameLabel = (friendly: boolean) => (friendly ? friendlyName : (name: string) => name);
