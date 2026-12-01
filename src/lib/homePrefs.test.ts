import { describe, expect, it } from "vitest";
import { DEFAULT_HOME_PREFS, normalizeHomePrefs, SIDEBAR_MAX, SIDEBAR_MIN } from "./homePrefs";

describe("normalizeHomePrefs", () => {
  it("falls back field by field and clamps the sidebar width", () => {
    expect(normalizeHomePrefs(null)).toEqual(DEFAULT_HOME_PREFS);
    expect(normalizeHomePrefs({ layout: "list", sort: "bogus", sidebarWidth: 9999, collapsed: ["a", 3], current: 5 })).toEqual({
      ...DEFAULT_HOME_PREFS, layout: "list", sidebarWidth: SIDEBAR_MAX, collapsed: ["a"],
    });
    expect(normalizeHomePrefs({ sidebarWidth: 1, sidebar: false, current: "f" })).toMatchObject({ sidebarWidth: SIDEBAR_MIN, sidebar: false, current: "f" });
  });
});

describe("home prefs cookie", async () => {
  const { homePrefsCookie, parseHomePrefsCookie } = await import("./homePrefs");
  it("round-trips through the cookie and drops folded folders when too long", () => {
    const p = { ...DEFAULT_HOME_PREFS, layout: "list" as const, current: "f1", collapsed: ["a", "b"] };
    const value = homePrefsCookie(p).split(";")[0].split("=")[1];
    expect(parseHomePrefsCookie(value)).toEqual(p);
    const big = { ...p, collapsed: Array.from({ length: 200 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`) };
    const bigValue = homePrefsCookie(big).split(";")[0].split("=")[1];
    expect(bigValue.length).toBeLessThan(3100);
    expect(parseHomePrefsCookie(bigValue)).toEqual({ ...p, collapsed: [] });
    expect(parseHomePrefsCookie(undefined)).toBeNull();
    expect(parseHomePrefsCookie("%7Bbad")).toBeNull();
  });
});
