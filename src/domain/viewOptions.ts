import { DEFAULT_SETTINGS } from "./factory";
import { LOGICAL_PROPS, type DesignSettings, type LogicalProp } from "./types";

/**
 * Diagram settings are application-wide (one set, stored in the database, applied to every diagram) and are never
 * part of a design or its JSON: view toggles as well as rendering settings (corner radius, line color, ...).
 */
export const VIEW_SETTING_KEYS = [
  "viewMode", "showGrid", "showLabels", "showMarkers", "showAttributes", "showDescriptions", "hideGroups", "dimOnSelect", "dimStrength",
  "logicalMandatory", "cornerRadius", "lineWidth", "lineColor", "stubLength", "labelDirection", "defaultTableColor", "animations",
  "groupIndent", "regionLabelGap",
] as const satisfies readonly (keyof DesignSettings)[];
export type ViewSettingKey = (typeof VIEW_SETTING_KEYS)[number];

export type ViewOptions = Pick<DesignSettings, ViewSettingKey> & {
  /** Whether the Properties panel is visible. */
  panelOpen: boolean;
  /** Whether the Scenarios panel (left) is visible. */
  scenarioPanelOpen: boolean;
  /** How many editing steps can be undone (0 = undo / redo off). */
  undoLimit: number;
};

export const DEFAULT_UNDO_LIMIT = 50;
/**
 * The darkest the selection dimming may get. Half is the hard ceiling: past it the tables being pushed back stop
 * being readable, which is not what dimming is for.
 */
export const MAX_DIM_STRENGTH = 0.5;
/** Range of the gap between a region's label and its outline (px). */
export const MAX_REGION_LABEL_GAP = 48;
/** Range of the table view's group indent setting (px per nesting level). */
export const MIN_GROUP_INDENT = 0;
export const MAX_GROUP_INDENT = 48;
export const MAX_UNDO_LIMIT = 500;

export const DEFAULT_VIEW_OPTIONS: ViewOptions = {
  viewMode: DEFAULT_SETTINGS.viewMode,
  showGrid: DEFAULT_SETTINGS.showGrid,
  dimOnSelect: DEFAULT_SETTINGS.dimOnSelect,
  dimStrength: DEFAULT_SETTINGS.dimStrength,
  showLabels: DEFAULT_SETTINGS.showLabels,
  showMarkers: DEFAULT_SETTINGS.showMarkers,
  showAttributes: DEFAULT_SETTINGS.showAttributes,
  showDescriptions: DEFAULT_SETTINGS.showDescriptions,
  hideGroups: DEFAULT_SETTINGS.hideGroups,
  logicalMandatory: [...DEFAULT_SETTINGS.logicalMandatory],
  cornerRadius: DEFAULT_SETTINGS.cornerRadius,
  lineWidth: DEFAULT_SETTINGS.lineWidth,
  lineColor: DEFAULT_SETTINGS.lineColor,
  stubLength: DEFAULT_SETTINGS.stubLength,
  labelDirection: DEFAULT_SETTINGS.labelDirection,
  defaultTableColor: DEFAULT_SETTINGS.defaultTableColor,
  animations: DEFAULT_SETTINGS.animations,
  groupIndent: DEFAULT_SETTINGS.groupIndent,
  regionLabelGap: DEFAULT_SETTINGS.regionLabelGap,
  panelOpen: true,
  scenarioPanelOpen: false,
  undoLimit: DEFAULT_UNDO_LIMIT,
};

const LOGICAL_KEYS = new Set<string>(LOGICAL_PROPS.map((p) => p.key));
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Merge unknown input over `base`, keeping only valid values of the right type. */
export function normalizeViewOptions(raw: unknown, base: ViewOptions = DEFAULT_VIEW_OPTIONS): ViewOptions {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bool = (k: keyof ViewOptions) => (typeof r[k] === "boolean" ? (r[k] as boolean) : (base[k] as boolean));
  const num = (k: keyof ViewOptions, min: number, max: number) =>
    typeof r[k] === "number" && Number.isFinite(r[k]) ? Math.min(max, Math.max(min, r[k] as number)) : (base[k] as number);
  const color = (k: keyof ViewOptions) => (typeof r[k] === "string" && HEX.test(r[k] as string) ? (r[k] as string) : (base[k] as string));
  return {
    viewMode: r.viewMode === "logical" || r.viewMode === "full" ? r.viewMode : base.viewMode,
    showGrid: bool("showGrid"),
    dimOnSelect: bool("dimOnSelect"),
    dimStrength: num("dimStrength", 0, MAX_DIM_STRENGTH),
    showLabels: bool("showLabels"),
    showMarkers: bool("showMarkers"),
    showAttributes: bool("showAttributes"),
    showDescriptions: bool("showDescriptions"),
    hideGroups: bool("hideGroups"),
    logicalMandatory: Array.isArray(r.logicalMandatory)
      ? [...new Set(r.logicalMandatory.filter((k): k is LogicalProp => typeof k === "string" && LOGICAL_KEYS.has(k)))]
      : [...base.logicalMandatory],
    cornerRadius: num("cornerRadius", 0, 30),
    lineWidth: num("lineWidth", 1, 5),
    lineColor: color("lineColor"),
    stubLength: num("stubLength", 10, 60),
    labelDirection: r.labelDirection === "parent-to-child" || r.labelDirection === "child-to-parent" ? r.labelDirection : base.labelDirection,
    defaultTableColor: color("defaultTableColor"),
    animations: bool("animations"),
    groupIndent: Math.round(num("groupIndent", MIN_GROUP_INDENT, MAX_GROUP_INDENT)),
    regionLabelGap: Math.round(num("regionLabelGap", 0, MAX_REGION_LABEL_GAP)),
    panelOpen: bool("panelOpen"),
    scenarioPanelOpen: bool("scenarioPanelOpen"),
    undoLimit: typeof r.undoLimit === "number" && Number.isFinite(r.undoLimit) ? Math.min(MAX_UNDO_LIMIT, Math.max(0, Math.round(r.undoLimit))) : base.undoLimit,
  };
}

/**
 * How dark the spotlight behind a **focused scenario step** is. Clicking a step in the Scenarios panel is asking
 * "show me this one", so it always dims the rest — the `dimOnSelect` setting is about selecting on the diagram
 * itself, not about this. The user's strength is used when they have dimming on; with it off (or at zero) the
 * default strength keeps the spotlight visible, because dimming is the whole point of the gesture.
 */
export const focusDimStrength = (s: Pick<DesignSettings, "dimOnSelect" | "dimStrength">): number =>
  s.dimOnSelect && s.dimStrength > 0 ? s.dimStrength : DEFAULT_SETTINGS.dimStrength;

/** Compile-time guarantee that every diagram setting is application-wide (fails to build if a key is missing above). */
const _everySettingIsGlobal: Exclude<keyof DesignSettings, ViewSettingKey> extends never ? true : never = true;
void _everySettingIsGlobal;

/** The diagram settings part of the stored options. */
export const settingsOf = (vo: ViewOptions): DesignSettings =>
  Object.fromEntries(VIEW_SETTING_KEYS.map((k) => [k, vo[k]])) as unknown as DesignSettings;

export const pickViewSettings = (s: Partial<DesignSettings>): Partial<Pick<DesignSettings, ViewSettingKey>> =>
  Object.fromEntries(VIEW_SETTING_KEYS.filter((k) => k in s).map((k) => [k, s[k]])) as Partial<Pick<DesignSettings, ViewSettingKey>>;

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : a === b;

export const sameViewOptions = (a: ViewOptions, b: ViewOptions) =>
  a.panelOpen === b.panelOpen && a.scenarioPanelOpen === b.scenarioPanelOpen && a.undoLimit === b.undoLimit && VIEW_SETTING_KEYS.every((k) => sameValue(a[k], b[k]));
