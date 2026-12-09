import { GRID, PLACE_GRID, snap, snapPos } from "./grid";
import { itemColumns } from "./model";
import { boundaryPoint, cleanPoints, MIN_REGION_POINTS, polygonCentroid } from "./region";
import type { Column, ColumnGroup, DesignData, DesignSettings, DummyRow, Point, Region, Relationship, Scenario, ScenarioGroup, ScenarioNode, TableGroup, TableIndex, TableItem, TableModel } from "./types";

// Re-exported so the many `@/domain/factory` importers keep working; they live in `domain/grid.ts`.
export { GRID, PLACE_GRID, snap, snapPos };

export const uid = (prefix = "id") =>
  `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

export const DEFAULT_SETTINGS: DesignSettings = {
  logicalMandatory: ["pk", "fk"],
  // Diagrams are read in the logical view; the full (physical) view is an option, never the default.
  viewMode: "logical",
  cornerRadius: 10,
  lineWidth: 1.5,
  lineColor: "#64748b",
  stubLength: 20,
  // The grid is a placing aid, not part of the picture: a fresh installation starts without it.
  showGrid: false,
  dimOnSelect: true,
  dimStrength: 0.32,
  showMarkers: true,
  showLabels: true,
  labelDirection: "parent-to-child",
  showAttributes: true,
  showDescriptions: true,
  hideGroups: false,
  defaultTableColor: "#3b82f6",
  animations: true,
  groupIndent: 16,
  regionLabelGap: 14,
};

export const TABLE_COLORS = [
  "#3b82f6", "#06b6d4", "#10b981", "#84cc16", "#f59e0b",
  "#f97316", "#ef4444", "#ec4899", "#8b5cf6", "#64748b",
];

export function newColumn(partial: Partial<Column> = {}): Column {
  return {
    kind: "column",
    id: uid("col"),
    name: "column",
    dataType: "VARCHAR(255)",
    primaryKey: false,
    notNull: false,
    unique: false,
    autoIncrement: false,
    defaultValue: "",
    check: "",
    description: "",
    enumValues: "",
    logicalErd: true,
    ...partial,
  };
}

export function newGroup(partial: Partial<ColumnGroup> = {}): ColumnGroup {
  return { kind: "group", id: uid("grp"), name: "group", description: "", collapsed: false, items: [], ...partial };
}

export function newTableGroup(partial: Partial<TableGroup> = {}): TableGroup {
  return { id: uid("tg"), name: "group", description: "", ...partial };
}

export function newIndex(partial: Partial<TableIndex> = {}): TableIndex {
  return { id: uid("idx"), name: "", columnIds: [], unique: false, ...partial };
}

export function newTable(partial: Partial<TableModel> = {}): TableModel {
  return {
    id: uid("tbl"),
    name: "new_table",
    shortDescription: "",
    description: "",
    color: DEFAULT_SETTINGS.defaultTableColor,
    groupId: null,
    x: 0,
    y: 0,
    width: 240,
    autoWidth: true,
    items: [newColumn({ name: "id", dataType: "INTEGER", primaryKey: true, notNull: true, autoIncrement: true })],
    indexes: [],
    dummyRows: [],
    ...partial,
  };
}

/** Starting look of a new region: its colour at low translucency for the body, stronger for the border. */
export const DEFAULT_REGION_FILL_OPACITY = 0.14;
export const DEFAULT_REGION_STROKE_OPACITY = 0.7;
export const DEFAULT_REGION_STROKE_WIDTH = 2;
export const REGION_COLORS = TABLE_COLORS;

export function newRegion(partial: Partial<Region> = {}): Region {
  return {
    id: uid("rgn"),
    label: "",
    description: "",
    showDescription: false,
    points: [],
    color: "#8b5cf6",
    fillOpacity: DEFAULT_REGION_FILL_OPACITY,
    strokeOpacity: DEFAULT_REGION_STROKE_OPACITY,
    strokeWidth: DEFAULT_REGION_STROKE_WIDTH,
    labelPos: null,
    ...partial,
  };
}

export function newDummyRow(partial: Partial<DummyRow> = {}): DummyRow {
  return { id: uid("row"), txNo: null, subTxNo: null, name: "", description: "", action: "create", where: "", values: {}, ...partial };
}

export function newScenario(partial: Partial<Scenario> = {}): Scenario {
  return { id: uid("scn"), number: 1, name: "", description: "", transactionNos: [], ...partial };
}

export function newScenarioGroup(partial: Partial<ScenarioGroup> = {}): ScenarioGroup {
  return { kind: "group", id: uid("sgr"), name: "", description: "", items: [], ...partial };
}

/** A whole, non-negative number or null (anything else). */
const intOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : null;

export function normalizeDummyRows(raw: unknown, colIds: Set<string>): DummyRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const values: Record<string, string> = {};
    if (o.values && typeof o.values === "object") {
      for (const [k, v] of Object.entries(o.values as Record<string, unknown>)) {
        if (colIds.has(k) && v !== null && v !== undefined && v !== "") values[k] = String(v);
      }
    }
    return [{
      id: typeof o.id === "string" && o.id ? o.id : uid("row"),
      txNo: intOrNull(o.txNo),
      subTxNo: intOrNull(o.subTxNo),
      name: typeof o.name === "string" ? o.name : "",
      description: typeof o.description === "string" ? o.description : "",
      action: o.action === "update" || o.action === "delete" ? o.action : "create",
      where: typeof o.where === "string" ? o.where : "",
      values,
    }];
  });
}

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const clamp01 = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/**
 * Background regions. A shape left with fewer than three corners (after snapping and dropping repeated corners)
 * is dropped: it could not be drawn. Ids are made unique, because the layer addresses regions by id.
 */
/**
 * A region's manual label position, or null for anything that is not one.
 *
 * An **inside** position used to be a spot on the outline too (`{ side: "inside", distance }`), from when both sides
 * were tied to it. Inside now means "anywhere in the region", so such a file is read as the offset from the region's
 * middle to that spot on the outline: the label stays where its author put it, under the rules that now apply.
 */
function labelPlacement(raw: unknown, points: Point[]): Region["labelPos"] {
  const o = raw as { distance?: unknown; side?: unknown; dx?: unknown; dy?: unknown } | null | undefined;
  if (!o || typeof o !== "object") return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  if (o.side === "inside") {
    const dx = num(o.dx), dy = num(o.dy);
    if (dx !== null && dy !== null) return { side: "inside", dx, dy };
    const d = num(o.distance);
    const b = d === null ? null : boundaryPoint(points, Math.max(0, d));
    if (!b) return null;
    const c = polygonCentroid(points);
    return { side: "inside", dx: Math.round(b.at.x - c.x), dy: Math.round(b.at.y - c.y) };
  }
  if (o.side !== "outside") return null;
  const d = num(o.distance);
  return d === null ? null : { side: "outside", distance: Math.max(0, d) };
}

export function normalizeRegions(raw: unknown): Region[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const pts: Point[] = Array.isArray(o.points)
      ? o.points.flatMap((p) => {
          const q = p as Record<string, unknown> | null;
          return q && typeof q === "object" && typeof q.x === "number" && typeof q.y === "number" && Number.isFinite(q.x) && Number.isFinite(q.y)
            ? [{ x: q.x, y: q.y }]
            : [];
        })
      : [];
    const points = cleanPoints(pts);
    if (points.length < MIN_REGION_POINTS) return [];
    let id = typeof o.id === "string" && o.id ? o.id : uid("rgn");
    if (seen.has(id)) id = uid("rgn");
    seen.add(id);
    const def = newRegion();
    return [{
      id,
      label: typeof o.label === "string" ? o.label : "",
      description: typeof o.description === "string" ? o.description : "",
      showDescription: o.showDescription === true,
      points,
      color: typeof o.color === "string" && HEX_COLOR.test(o.color.trim()) ? o.color.trim() : def.color,
      fillOpacity: clamp01(o.fillOpacity, def.fillOpacity),
      strokeOpacity: clamp01(o.strokeOpacity, def.strokeOpacity),
      strokeWidth: typeof o.strokeWidth === "number" && Number.isFinite(o.strokeWidth) ? Math.min(20, Math.max(0, o.strokeWidth)) : def.strokeWidth,
      labelPos: labelPlacement(o.labelPos, points),
    }];
  });
}

/** Scenarios (content only); a repeated id gets a new one. Any `groupId` (older files) is read by `normalizeScenarioItems`. */
export function normalizeScenarios(raw: unknown): Scenario[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((r, i) => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const nos = Array.isArray(o.transactionNos) ? o.transactionNos.map(intOrNull).filter((n): n is number => n !== null) : [];
    let id = typeof o.id === "string" && o.id ? o.id : uid("scn");
    if (seen.has(id)) id = uid("scn");
    seen.add(id);
    return [{
      id,
      number: intOrNull(o.number) ?? i + 1,
      name: typeof o.name === "string" ? o.name : "",
      description: typeof o.description === "string" ? o.description : "",
      transactionNos: [...new Set(nos)].sort((a, b) => a - b),
    }];
  });
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The scenario tree. `rawItems` is the stored tree (`scenarioItems`): scenario refs to unknown or already placed
 * scenarios are dropped, and a group id that is repeated (or is a scenario's id) gets a new one.
 *
 * Files without it (older versions) had flat `scenarioGroups` (each maybe with a `parentId`) and a `groupId` on each
 * scenario: they are turned into the tree — in each group its sub-groups (in file order) then its scenarios (by
 * number); a dangling `groupId` / `parentId` means the top level, and a `parentId` cycle is cut.
 *
 * Either way, a scenario missing from the tree is added at the end of the top level (by number), so every scenario
 * has exactly one place.
 */
export function normalizeScenarioItems(rawItems: unknown, scenarios: Scenario[], rawScenarios?: unknown, rawGroups?: unknown): ScenarioNode[] {
  const known = new Set(scenarios.map((s) => s.id));
  const placed = new Set<string>();
  const ids = new Set<string>(known);
  const groupId = (v: unknown) => {
    let id = typeof v === "string" && v ? v : uid("sgr");
    if (ids.has(id)) id = uid("sgr");
    ids.add(id);
    return id;
  };
  const byNumber = (a: Scenario, b: Scenario) => a.number - b.number;
  let items: ScenarioNode[];
  if (Array.isArray(rawItems)) {
    const read = (list: unknown[]): ScenarioNode[] => list.flatMap((r): ScenarioNode[] => {
      if (!r || typeof r !== "object") return [];
      const o = r as Record<string, unknown>;
      if (o.kind === "group") {
        return [{ kind: "group", id: groupId(o.id), name: str(o.name), description: str(o.description), items: Array.isArray(o.items) ? read(o.items) : [] }];
      }
      if (typeof o.id !== "string" || !known.has(o.id) || placed.has(o.id)) return [];
      placed.add(o.id);
      return [{ kind: "scenario", id: o.id }];
    });
    items = read(rawItems);
  } else {
    // Older files: flat groups + `parentId` / `groupId` links.
    const flat = (Array.isArray(rawGroups) ? rawGroups : []).flatMap((r) => {
      if (!r || typeof r !== "object") return [];
      const o = r as Record<string, unknown>;
      return [{ rawId: typeof o.id === "string" ? o.id : "", parentId: typeof o.parentId === "string" ? o.parentId : null, group: { kind: "group" as const, id: groupId(o.id), name: str(o.name), description: str(o.description), items: [] as ScenarioNode[] } }];
    });
    // The first group with a given file id is the one links point to.
    const byRawId = new Map<string, (typeof flat)[number]>();
    for (const f of flat) if (f.rawId && !byRawId.has(f.rawId)) byRawId.set(f.rawId, f);
    const parentOf = (f: (typeof flat)[number]) => {
      const p = f.parentId ? byRawId.get(f.parentId) : undefined;
      return p && p !== f ? p : undefined;
    };
    // Cut cycles: a group whose ancestors lead back to it goes to the top level.
    const top = new Set<(typeof flat)[number]>();
    for (const f of flat) {
      const path = new Set([f]);
      for (let p = parentOf(f); p; p = parentOf(p)) {
        if (path.has(p)) { top.add(f); break; }
        path.add(p);
      }
    }
    const rawSc = Array.isArray(rawScenarios) ? rawScenarios as Record<string, unknown>[] : [];
    const scGroup = new Map<string, string>();
    for (const r of rawSc) if (r && typeof r === "object" && typeof r.id === "string" && typeof r.groupId === "string") scGroup.set(r.id, r.groupId);
    const owner = (f: (typeof flat)[number]) => (top.has(f) ? undefined : parentOf(f));
    for (const f of flat) owner(f)?.group.items.push(f.group);
    for (const sc of [...scenarios].sort(byNumber)) {
      const g = byRawId.get(scGroup.get(sc.id) ?? "");
      if (g) { g.group.items.push({ kind: "scenario", id: sc.id }); placed.add(sc.id); }
    }
    items = flat.filter((f) => !owner(f)).map((f) => f.group);
  }
  for (const sc of [...scenarios].sort(byNumber)) if (!placed.has(sc.id)) items.push({ kind: "scenario", id: sc.id });
  return items;
}

export function newRelationship(partial: Partial<Relationship> & Pick<Relationship, "fromTableId" | "fromColumnId" | "toTableId" | "toColumnId">): Relationship {
  return { id: uid("rel"), onDelete: "NO ACTION", onUpdate: "NO ACTION", label: "", bend: 0, labelPos: null, ...partial };
}

/**
 * Columns and (nested) groups. Older files stored a group's columns in `columns` (groups could not nest then);
 * they are read into `items`.
 */
function normalizeItems(raw: unknown): TableItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((it): TableItem[] => {
    if (!it || typeof it !== "object") return [];
    if (it.kind === "group") {
      const { columns, items, ...rest } = it as Partial<ColumnGroup> & { columns?: unknown };
      return [{ ...newGroup(), ...rest, kind: "group", items: normalizeItems(items ?? columns) }];
    }
    return [{ ...newColumn(), ...it, kind: "column" }];
  });
}

export function emptyDesignData(): DesignData {
  return { tableGroups: [], tables: [], regions: [], relationships: [], scenarios: [], scenarioItems: [] };
}

/**
 * Normalise unknown JSON into a complete DesignData (fills defaults, snaps to grid).
 * Anything else (e.g. a `settings` block from older files / rows) is dropped: settings are application-wide.
 */
export function normalizeDesignData(raw: Partial<DesignData> | undefined): DesignData {
  const tableGroups = (raw?.tableGroups ?? []).map((g) => ({ ...newTableGroup(), ...g }));
  const groupIds = new Set(tableGroups.map((g) => g.id));
  const tables = (raw?.tables ?? []).map((t) => ({
    ...newTable(),
    ...t,
    // Older designs have only `description`: it stays the detailed description; the short one starts empty.
    shortDescription: typeof t.shortDescription === "string" ? t.shortDescription : "",
    description: typeof t.description === "string" ? t.description : "",
    indexes: [] as TableIndex[],
    groupId: t.groupId && groupIds.has(t.groupId) ? t.groupId : null,
    x: snapPos(t.x ?? 0),
    y: snapPos(t.y ?? 0),
    width: Math.max(160, snapPos(t.width ?? 240)),
    items: normalizeItems(t.items),
  }));
  // Indexes: keep only well-formed ones, with columns that exist in their table (no duplicates, never empty).
  const rawIndexes = new Map((raw?.tables ?? []).map((t) => [t.id, t.indexes]));
  for (const t of tables) {
    const colIds = new Set(itemColumns(t.items).map((c) => c.id));
    t.dummyRows = normalizeDummyRows((raw?.tables ?? []).find((r) => r.id === t.id)?.dummyRows, colIds);
    const list = rawIndexes.get(t.id);
    if (!Array.isArray(list)) continue;
    for (const ix of list) {
      if (!ix || typeof ix !== "object" || !Array.isArray(ix.columnIds)) continue;
      const columnIds = ix.columnIds.filter((id, i, a) => typeof id === "string" && colIds.has(id) && a.indexOf(id) === i);
      if (columnIds.length === 0) continue;
      t.indexes.push({ ...newIndex(), ...ix, name: typeof ix.name === "string" ? ix.name : "", unique: ix.unique === true, columnIds });
    }
  }
  const relationships = (raw?.relationships ?? []).map((r) => {
    const rel = { ...newRelationship(r), ...r };
    const lp = rel.labelPos as { from?: unknown; distance?: unknown } | null | undefined;
    rel.labelPos =
      lp && (lp.from === "start" || lp.from === "end") && typeof lp.distance === "number" && Number.isFinite(lp.distance)
        ? { from: lp.from, distance: Math.max(0, lp.distance) }
        : null;
    return rel;
  });
  const scenarios = normalizeScenarios(raw?.scenarios);
  const legacy = raw as { scenarioGroups?: unknown } | undefined;
  const scenarioItems = normalizeScenarioItems(raw?.scenarioItems, scenarios, raw?.scenarios, legacy?.scenarioGroups);
  const regions = normalizeRegions(raw?.regions);
  return { tableGroups, tables, regions, relationships, scenarios, scenarioItems };
}
