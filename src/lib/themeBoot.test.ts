import { describe, expect, it } from "vitest";
import { THEME_BOOT_SCRIPT } from "./themeBoot";

/** Runs the <head> boot script against a fake document / matchMedia. */
function boot(cookie: string, osDark: boolean) {
  const classes = new Set<string>();
  const el = { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) }, dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  new Function("document", "matchMedia", THEME_BOOT_SCRIPT)({ cookie, documentElement: el }, () => ({ matches: osDark }));
  return { dark: classes.has("dark"), theme: el.dataset.theme, scheme: el.style.colorScheme };
}

describe("theme boot script", () => {
  it("applies the saved theme before paint, defaulting to light", () => {
    expect(boot("", true)).toEqual({ dark: false, theme: "light", scheme: "light" });
    expect(boot("a=1; dbd_theme=dark", false)).toEqual({ dark: true, theme: "dark", scheme: "dark" });
    expect(boot("dbd_theme=system", true)).toMatchObject({ dark: true, theme: "system" });
    expect(boot("dbd_theme=system", false)).toMatchObject({ dark: false, theme: "system" });
    expect(boot("dbd_theme=bogus", true)).toMatchObject({ dark: false, theme: "light" });
  });
});
