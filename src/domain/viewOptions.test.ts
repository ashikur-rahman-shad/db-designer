import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW_OPTIONS, MAX_DIM_STRENGTH, MAX_REGION_LABEL_GAP, focusDimStrength, normalizeViewOptions } from "./viewOptions";

describe("view options", () => {
  it("hideGroups defaults to false, is validated and kept", () => {
    expect(DEFAULT_VIEW_OPTIONS.hideGroups).toBe(false);
    expect(normalizeViewOptions({ hideGroups: true }).hideGroups).toBe(true);
    expect(normalizeViewOptions({ hideGroups: "yes" }).hideGroups).toBe(false);
    // options saved before hideGroups existed still load
    expect(normalizeViewOptions({ viewMode: "logical", showGrid: false }).hideGroups).toBe(false);
  });
});

describe("selection dimming settings", () => {
  it("is on by default, and a fresh installation starts without the grid", () => {
    expect(DEFAULT_VIEW_OPTIONS.dimOnSelect).toBe(true);
    expect(DEFAULT_VIEW_OPTIONS.showGrid).toBe(false);
  });

  it("the strength never goes past half, and junk falls back to the default", () => {
    expect(normalizeViewOptions({}).dimStrength).toBe(0.32);
    expect(normalizeViewOptions({ dimStrength: 0.4 }).dimStrength).toBe(0.4);
    expect(normalizeViewOptions({ dimStrength: 1 }).dimStrength).toBe(MAX_DIM_STRENGTH);
    expect(normalizeViewOptions({ dimStrength: 0.9 }).dimStrength).toBe(MAX_DIM_STRENGTH);
    expect(MAX_DIM_STRENGTH).toBe(0.5);
    expect(normalizeViewOptions({ dimStrength: -2 }).dimStrength).toBe(0);
    expect(normalizeViewOptions({ dimStrength: "dark" }).dimStrength).toBe(0.32);
  });

  it("can be switched off, and options saved before it existed still load", () => {
    expect(normalizeViewOptions({ dimOnSelect: false }).dimOnSelect).toBe(false);
    expect(normalizeViewOptions({ dimOnSelect: "no" }).dimOnSelect).toBe(true);
    const old = normalizeViewOptions({ viewMode: "logical", showGrid: true });
    expect([old.dimOnSelect, old.dimStrength]).toEqual([true, 0.32]);
    // ... and a stored "show grid" is kept: the new default is for fresh installations only.
    expect(old.showGrid).toBe(true);
  });
});

describe("focusDimStrength: a focused scenario step always dims", () => {
  it("uses the user's strength while diagram dimming is on", () => {
    expect(focusDimStrength({ dimOnSelect: true, dimStrength: 0.5 })).toBe(0.5);
    expect(focusDimStrength({ dimOnSelect: true, dimStrength: 0.1 })).toBe(0.1);
  });

  it("falls back to the default when diagram dimming is off or at zero, so the spotlight still shows", () => {
    const def = DEFAULT_VIEW_OPTIONS.dimStrength;
    expect(focusDimStrength({ dimOnSelect: false, dimStrength: 0.4 })).toBe(def);
    expect(focusDimStrength({ dimOnSelect: true, dimStrength: 0 })).toBe(def);
    expect(focusDimStrength({ dimOnSelect: false, dimStrength: 0 })).toBe(def);
    expect(def).toBeGreaterThan(0);
  });
});

describe("region label gap setting", () => {
  it("defaults to a visible gap and stays within range (whole px)", () => {
    expect(DEFAULT_VIEW_OPTIONS.regionLabelGap).toBe(14);
    expect(normalizeViewOptions({}).regionLabelGap).toBe(14);
    expect(normalizeViewOptions({ regionLabelGap: 0 }).regionLabelGap).toBe(0);
    expect(normalizeViewOptions({ regionLabelGap: 999 }).regionLabelGap).toBe(MAX_REGION_LABEL_GAP);
    expect(normalizeViewOptions({ regionLabelGap: -4 }).regionLabelGap).toBe(0);
    expect(normalizeViewOptions({ regionLabelGap: 7.6 }).regionLabelGap).toBe(8);
    // Options saved before the setting existed still load.
    expect(normalizeViewOptions({ viewMode: "logical" }).regionLabelGap).toBe(14);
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
