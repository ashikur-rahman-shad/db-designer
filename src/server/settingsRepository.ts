import { DEFAULT_VIEW_OPTIONS, normalizeViewOptions, type ViewOptions } from "@/domain/viewOptions";
import { getDb } from "./db";

/**
 * Diagram settings are kept per user: "viewOptions" for the superadmin (user 0, which also keeps the settings saved
 * before there were accounts), "viewOptions:<user id>" for everyone else.
 */
const viewKey = (userId: number) => (userId === 0 ? "viewOptions" : `viewOptions:${userId}`);

export const settingsRepository = {
  /** The user's remembered view options, or null if they never changed any (callers then seed their own). */
  getViewOptions(userId = 0): ViewOptions | null {
    const row = getDb().prepare("SELECT value FROM app_settings WHERE key = ?").get(viewKey(userId)) as { value: string } | undefined;
    if (!row) return null;
    try {
      return normalizeViewOptions(JSON.parse(row.value));
    } catch {
      return null;
    }
  },

  /** Merge `patch` into the stored view options (unknown / invalid fields are ignored). */
  setViewOptions(patch: unknown, userId = 0): ViewOptions {
    const base = this.getViewOptions(userId) ?? DEFAULT_VIEW_OPTIONS;
    const next = normalizeViewOptions(patch, base);
    getDb()
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(viewKey(userId), JSON.stringify(next), new Date().toISOString());
    return next;
  },
};
