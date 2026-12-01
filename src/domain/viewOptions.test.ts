import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW_OPTIONS, normalizeViewOptions } from "./viewOptions";

describe("view options", () => {
  it("hideGroups defaults to false, is validated and kept", () => {
    expect(DEFAULT_VIEW_OPTIONS.hideGroups).toBe(false);
    expect(normalizeViewOptions({ hideGroups: true }).hideGroups).toBe(true);
    expect(normalizeViewOptions({ hideGroups: "yes" }).hideGroups).toBe(false);
    // options saved before hideGroups existed still load
    expect(normalizeViewOptions({ viewMode: "logical", showGrid: false }).hideGroups).toBe(false);
  });
});

describe("groupIndent setting", () => {
  it("defaults to 16px and is kept within 0..48 (whole px)", () => {
    expect(normalizeViewOptions({}).groupIndent).toBe(16);
    expect(normalizeViewOptions({ groupIndent: 24 }).groupIndent).toBe(24);
    expect(normalizeViewOptions({ groupIndent: 200 }).groupIndent).toBe(48);
    expect(normalizeViewOptions({ groupIndent: -5 }).groupIndent).toBe(0);
    expect(normalizeViewOptions({ groupIndent: 9.6 }).groupIndent).toBe(10);
    expect(normalizeViewOptions({ groupIndent: "x" }).groupIndent).toBe(16);
  });
});
