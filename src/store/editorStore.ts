import { create } from "zustand";
import type { Access } from "@/domain/access";
import { current, original } from "immer";
import { immer } from "zustand/middleware/immer";
import { REGION_COLORS, newColumn, uid, newDummyRow, newGroup, newIndex, newRegion, newRelationship, newScenario, newScenarioGroup, newTable, newTableGroup, snapPos } from "@/domain/factory";
import { asPlainCopy, columnNamesOf, copyItems, copyName } from "@/domain/copy";
import { PLACE_GRID } from "@/domain/grid";
import { cleanPoints, MIN_REGION_POINTS, snapPoints, withCornerAt } from "@/domain/region";
import { allColumns, allGroups, detachItem, findColumn, findGroup, hasItem, itemGroups, locateItem, pruneDummyValues, pruneIndexes, pruneRelationships, detachScenarioNode, findScenarioGroup, locateScenarioNode, scenarioGroups, scenarioGroupTxNos, scenarioTableIds } from "@/domain/model";
import type { SimulationInfo } from "@/lib/simulationTypes";
import { DEFAULT_UNDO_LIMIT, DEFAULT_VIEW_OPTIONS, MAX_UNDO_LIMIT, normalizeViewOptions, pickViewSettings, settingsOf, type ViewOptions } from "@/domain/viewOptions";
import type {
  Column, ColumnGroup, Design, DesignData, DesignMeta, DesignSettings, DummyRow, Point, Region, Relationship, Scenario, ScenarioGroup, TableGroup, TableIndex, TableItem, TableModel, VersionInfo, ViewingVersion,
} from "@/domain/types";

/**
 * What is selected on the canvas. A table (header / description) shows all its properties;
 * a column or a column group shows only its own properties.
 */
export type Selection =
  | { type: "table" | "relationship"; id: string }
  /** A background region of the polygon layer (its label, description and colour are edited in the Properties panel). */
  | { type: "region"; id: string }
  /** A scenario: edited in the Properties panel (the Scenarios panel on the left is view-only). */
  | { type: "scenario"; id: string }
  /** A scenario group (edited in the Properties panel too). */
  | { type: "scenarioGroup"; id: string }
  | { type: "column" | "group"; tableId: string; id: string }
  /** Several tables (Ctrl+click, Ctrl+A or the selection rectangle). Always 2 or more ids. */
  | { type: "tables"; ids: string[] }
  | null;

/** Table ids implied by a selection (a column / group counts as its table). */
/**
 * Tables a selected scenario (or every scenario of a selected scenario group) touches, through its transactions'
 * dummy rows; null when no scenario / group is selected. The canvas highlights them and dims the rest.
 */
export function useScenarioTables(): Set<string> | null {
  const sel = useEditor((s) => s.selection);
  const data = useEditor((s) => s.data);
  if (sel?.type === "scenarioGroup") {
    return findScenarioGroup(data, sel.id) ? scenarioTableIds(data, scenarioGroupTxNos(data, sel.id)) : null;
  }
  if (sel?.type !== "scenario") return null;
  const sc = data.scenarios.find((x) => x.id === sel.id);
  return sc ? scenarioTableIds(data, sc.transactionNos) : null;
}

/**
 * The step (dummy row) clicked in the Scenarios panel, **while its scenario is still the selection**. Anything that
 * changes the selection therefore ends the focus and its spotlight: clicking empty canvas (which selects nothing),
 * picking another table, or selecting a different scenario.
 */
export function activeScenarioFocus(s: Pick<EditorState, "scenarioFocus" | "selection">): ScenarioFocus | null {
  const f = s.scenarioFocus;
  return f && s.selection?.type === "scenario" && s.selection.id === f.scenarioId ? f : null;
}

/** `activeScenarioFocus` of the current state, for components. Its table gets a second, stronger highlight on the canvas. */
export function useScenarioFocus(): ScenarioFocus | null {
  return useEditor(activeScenarioFocus);
}

export interface ScenarioFocus {
  scenarioId: string;
  tableId: string;
  /** The clicked dummy row; null when the table itself (a block's table name) was clicked. */
  rowId: string | null;
}

export function selectedTableIds(sel: Selection): string[] {
  if (!sel) return [];
  if (sel.type === "table") return [sel.id];
  if (sel.type === "tables") return sel.ids;
  if (sel.type === "column" || sel.type === "group") return [sel.tableId];
  return [];
}
/** One undo step: the design content before a change. */
interface Snapshot {
  meta: DesignMeta;
  data: DesignData;
}

/** Edits closer together than this (typing, dragging) are merged into a single undo step. */
const UNDO_MERGE_MS = 600;

/** Valid undo limit (0 = undo disabled), or `fallback` for junk. */
export function normalizeUndoLimit(v: unknown, fallback = DEFAULT_UNDO_LIMIT): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(MAX_UNDO_LIMIT, Math.max(0, Math.round(v))) : fallback;
}

/** Where a new column / group goes in its container: "start", "end", or right after the item with id `after`. */
export type InsertPlace = "start" | "end" | { after: string };

/** Inserts `item` into `list` at `place` (at the end when `place` is omitted or its `after` item is not in the list). */
function insertAt(list: TableItem[], item: TableItem, place: InsertPlace = "end"): void {
  if (place === "start") { list.unshift(item); return; }
  const at = place === "end" ? -1 : list.findIndex((i) => i.id === place.after);
  list.splice(at < 0 ? list.length : at + 1, 0, item);
}

function selectionStillValid(sel: Selection, data: DesignData): boolean {
  if (!sel) return true;
  if (sel.type === "relationship") return data.relationships.some((r) => r.id === sel.id);
  if (sel.type === "region") return (data.regions ?? []).some((r) => r.id === sel.id);
  if (sel.type === "scenario") return (data.scenarios ?? []).some((x) => x.id === sel.id);
  if (sel.type === "scenarioGroup") return !!findScenarioGroup(data, sel.id);
  if (sel.type === "tables") return sel.ids.every((id) => data.tables.some((t) => t.id === id));
  if (!("tableId" in sel)) return data.tables.some((x) => x.id === sel.id);
  const t = data.tables.find((x) => x.id === sel.tableId);
  if (!t) return false;
  return hasItem(t, sel.id);
}

/** Which parts of the table Properties panel are collapsed (view state, shared by all tables, never saved). */
export interface PanelCollapse {
  columns: boolean;
  indexes: boolean;
  dummyData: boolean;
  /** Column group ids collapsed in the panel (independent of the group's collapsed state on the diagram). */
  groups: string[];
}

export type DetailTab = "structure" | "data";

/**
 * Database simulation (view state, never saved). While it is on, the Properties panel shows the selected table's rows,
 * the left panel is the SQL panel instead of the Scenarios panel (same shown / hidden state), and opening a table (double-click) shows its rows instead of the table view.
 */
export interface SimulationState {
  status: "off" | "starting" | "on";
  /** The simulation database as last started / rebuilt. */
  info: SimulationInfo | null;
  /** Bumped whenever the simulation data may have changed (an insert, a query): open data views reload. */
  dataRev: number;
}

export type SaveStatus = "saved" | "dirty" | "saving" | "error";

/**
 * Editor mode (top bar): Edit changes the design; View only looks (nothing can be edited, moved or dragged; selecting,
 * searching, opening tables, folding groups and the view itself still work). Simulate is the database simulation
 * (`simulation.status`), which is read-only for the design too.
 */
export type EditorMode = "edit" | "view";

/** What a right-click on the canvas points at (the menu shows that thing's basic properties). */
export type CanvasMenuTarget =
  | { type: "table"; id: string }
  | { type: "column" | "group"; tableId: string; id: string }
  /** A region; `at` (world coordinates) = where it was right-clicked, offered as the place for a new corner. */
  | { type: "region"; id: string; at?: Point }
  /** One corner of a region's outline (`index` into its `points`), from its handle on the selected region. */
  | { type: "regionPoint"; id: string; index: number }
  /** Empty canvas: `x` / `y` are world coordinates, where a new table would go. */
  | { type: "canvas"; x: number; y: number };

/** The open right-click menu: what it is about, and where on the screen it was asked for. */
export interface CanvasMenu {
  at: { x: number; y: number };
  target: CanvasMenuTarget;
}

/**
 * Which layer of the canvas the pointer works on. "tables" is the normal one (tables and relationship lines).
 * "regions" raises the background-region layer above the tables and makes it the only one that answers the pointer,
 * so regions can be drawn over the diagram without the tables underneath getting in the way. A view state, never saved.
 *
 * The region layer has no tool to choose: pressing and dragging on empty canvas outlines a new region, pressing a
 * region picks it (see `RegionLayer`). It is offered in Edit mode only, so leaving Edit goes back to "tables".
 */
export type CanvasLayer = "tables" | "regions";

interface EditorState {
  id: string;
  meta: DesignMeta;
  data: DesignData;
  /** The application-wide diagram settings (one set for the whole app, saved by EditorTemplate; never part of a design). */
  settings: DesignSettings;
  /** Incremented on every persisted change; drives autosave. */
  rev: number;
  /** Incremented on every load(); tells autosave which loaded design a `rev` belongs to. */
  loadSeq: number;
  saveStatus: SaveStatus;
  selection: Selection;
  view: { x: number; y: number; zoom: number };
  /** Table whose detail dialog is open (not persisted). */
  detailTableId: string | null;
  /** Step clicked in the Scenarios panel (view state; it only counts while that scenario stays selected). */
  scenarioFocus: ScenarioFocus | null;
  /** Focus a step of the selected scenario (the same step again, or null, clears it). */
  focusScenarioRow(focus: ScenarioFocus | null): void;
  /** The open canvas right-click menu (view state, never saved); null = none. */
  canvasMenu: CanvasMenu | null;
  openCanvasMenu(menu: CanvasMenu): void;
  closeCanvasMenu(): void;
  /** The layer the pointer works on (see `CanvasLayer`). */
  activeLayer: CanvasLayer;
  /** Switch layers. Leaving a layer drops the selection, so the Properties panel always shows something from the active layer. */
  setActiveLayer(layer: CanvasLayer): void;
  /** Whether the Properties panel is visible (UI preference, not saved with the design). */
  panelOpen: boolean;
  /** Text typed in the top-bar search (not persisted); "" = no search. */
  search: string;
  setSearch(q: string): void;
  versionInfo: VersionInfo;
  /** When the design content last changed (ISO time): the saved time at load, then the time of each edit. */
  updatedAt: string;
  /** Undo / redo history (design content only; view state is never part of it). */
  past: Snapshot[];
  future: Snapshot[];
  /** Maximum number of undo steps kept (0 = undo / redo disabled). A user preference. */
  undoLimit: number;
  setUndoLimit(n: number): void;
  undo(): void;
  redo(): void;
  /** Set while an old version is open: the editor is read-only and never saves. */
  viewing: ViewingVersion | null;
  /** Edit or View (see `EditorMode`; a view state, never saved). Simulate is `simulation.status`. */
  mode: EditorMode;
  setMode(mode: EditorMode): void;
  /**
   * What the user may do with this design (see `domain/access.ts`). With "view" the editor stays in View mode: Edit
   * and Simulate are refused. Set by EditorTemplate on load.
   */
  access: Access;
  /** Addresses of the design itself and of the folder to go back to. */
  links: { self: string; back: string };
  setAccess(access: Access, links: { self: string; back: string }): void;

  openDetail(id: string | null): void;
  simulation: SimulationState;
  setSimulation(patch: Partial<SimulationState>): void;
  /** Tell open data views that the simulation data changed. */
  bumpSimulationData(): void;
  /** Relationship under the pointer (line or label): both drawing layers highlight it. */
  hoverRelId: string | null;
  setHoverRel(id: string | null): void;
  setPanelOpen(open: boolean): void;
  /** Whether the Scenarios panel (left) is visible (UI preference, not saved with the design). */
  scenarioPanelOpen: boolean;
  setScenarioPanelOpen(open: boolean): void;
  panelCollapse: PanelCollapse;
  setPanelCollapse(patch: Partial<PanelCollapse>): void;
  togglePanelGroup(groupId: string): void;
  /** Tab shown in the table view. */
  detailTab: DetailTab;
  /** Open the table view (`openDetail`) on a given tab. */
  openDetailTab(id: string, tab: DetailTab): void;
  setDetailTab(tab: DetailTab): void;
  /**
   * Replace the editor content. `viewOptions` are the application-wide diagram settings; omitted = keep the current ones. Column groups always start collapsed.
   */
  load(design: Design, versionInfo?: VersionInfo, viewing?: ViewingVersion | null, viewOptions?: ViewOptions): void;
  setVersionInfo(v: VersionInfo): void;
  setSaveStatus(s: SaveStatus): void;
  setView(v: Partial<EditorState["view"]>): void;
  select(sel: Selection): void;
  /** Select exactly these tables (0 = nothing, 1 = a single table, 2+ = a multi-selection). */
  selectTables(ids: string[]): void;
  /** Ctrl+click: add the table to / remove it from the selected tables. */
  toggleTableSelection(id: string): void;
  selectAllTables(): void;
  setMeta(m: Partial<DesignMeta>): void;
  replaceAll(data: DesignData, meta?: Partial<DesignMeta>): void;

  addTable(x: number, y: number): string;
  updateTable(id: string, patch: Partial<Omit<TableModel, "id" | "items">>): void;
  moveTable(id: string, x: number, y: number): void;
  /** Move several tables at once (one change, positions snapped to the grid). */
  moveTables(entries: { id: string; x: number; y: number }[]): void;
  updateTables(ids: string[], patch: Partial<Pick<TableModel, "color">>): void;
  setTablesGroup(ids: string[], groupId: string | null): void;
  deleteTables(ids: string[]): void;
  deleteTable(id: string): void;
  /**
   * A copy of the table beside the original, named `<name>_copy`: its columns, groups and indexes, with fresh ids.
   * Relationships and dummy rows are NOT copied — a foreign key and a `(txNo, subTxNo)` pair each belong to one
   * place in the design, so copying them would duplicate what has to stay unique. Returns the new table's id.
   */
  duplicateTable(id: string): string | null;

  /** Adds a column to the table / group `groupId`: at `place` in it (default: at the end). Returns its id. */
  addColumn(tableId: string, groupId?: string | null, place?: InsertPlace): string;
  updateColumn(tableId: string, colId: string, patch: Partial<Omit<Column, "id" | "kind">>): void;
  deleteColumn(tableId: string, colId: string): void;
  /** A copy of the column right after it, named `<name>_copy` (never a second primary key / identity column). */
  duplicateColumn(tableId: string, colId: string): string | null;
  /** Add an index on the given columns (default: none yet; the caller then picks columns). */
  addIndex(tableId: string, init?: Partial<Pick<TableIndex, "name" | "columnIds" | "unique">>): string;
  updateIndex(tableId: string, indexId: string, patch: Partial<Pick<TableIndex, "name" | "columnIds" | "unique">>): void;
  deleteIndex(tableId: string, indexId: string): void;
  /** Make exactly these columns (in table order) the primary key: more than one = a composite primary key. */
  setPrimaryKey(tableId: string, columnIds: string[]): void;
  /** Reorder a column (or group) within its container (table root or group). */
  moveColumn(tableId: string, colId: string, dir: -1 | 1): void;
  /**
   * Move a column or a group into `containerId` (a group id, or null for the table root), placing it before
   * `beforeId` (null = at the end). Groups may be nested, but never into themselves or one of their sub-groups.
   */
  moveNode(tableId: string, nodeId: string, containerId: string | null, beforeId: string | null): void;
  moveColumnToGroup(tableId: string, colId: string, groupId: string | null): void;

  /** Adds a group to the table, or to group `parentId` (a sub-group): at `place` in it (default: at the end). Returns its id. */
  addGroup(tableId: string, parentId?: string | null, place?: InsertPlace): string;
  updateGroup(tableId: string, groupId: string, patch: Partial<Pick<ColumnGroup, "name" | "description" | "collapsed">>): void;
  /** Removes the group; its columns and sub-groups are kept, one level up. */
  deleteGroup(tableId: string, groupId: string): void;
  /** A copy of the group right after it (with everything in it), named `<name>_copy`; its columns are renamed too. */
  duplicateGroup(tableId: string, groupId: string): string | null;
  moveItem(tableId: string, itemId: string, dir: -1 | 1): void;

  addDummyRow(tableId: string, init?: Partial<Omit<DummyRow, "id">>): string;
  updateDummyRow(tableId: string, rowId: string, patch: Partial<Pick<DummyRow, "txNo" | "subTxNo" | "name" | "description" | "action" | "where">>): void;
  setDummyValue(tableId: string, rowId: string, columnId: string, value: string): void;
  deleteDummyRow(tableId: string, rowId: string): void;

  /** Adds a scenario with the next free number, at the end of group `groupId` (or of the top level). */
  addScenario(groupId?: string | null): string;
  updateScenario(id: string, patch: Partial<Omit<Scenario, "id">>): void;
  deleteScenario(id: string): void;
  /** Adds a scenario group at the end of `parentId` (or of the top level). */
  addScenarioGroup(parentId?: string | null): string;
  updateScenarioGroup(id: string, patch: Partial<Pick<ScenarioGroup, "name" | "description">>): void;
  /** Deletes the group; its scenarios and sub-groups stay, in its place (like deleting a column group). */
  deleteScenarioGroup(id: string): void;
  /**
   * Moves a scenario or scenario group in the scenario tree: into `containerId` (a group id, null = top level),
   * before `beforeId` (null = at the end). A group never goes into itself or one of its own sub-groups.
   */
  moveScenarioNode(nodeId: string, containerId: string | null, beforeId: string | null): void;

  setForeignKey(tableId: string, colId: string, target: { tableId: string; columnId: string } | null): void;
  updateRelationship(id: string, patch: Partial<Omit<Relationship, "id">>): void;
  deleteRelationship(id: string): void;

  /**
   * Background regions (the polygon layer). `points` are world coordinates in drawing order; the polygon closes
   * itself, so the first corner never has to be repeated. A shape with fewer than 3 corners is refused.
   */
  addRegion(points: Point[]): string | null;
  updateRegion(id: string, patch: Partial<Omit<Region, "id" | "points">>): void;
  /** Replace a region's outline (used by moving the whole shape and by dragging a single corner). */
  setRegionPoints(id: string, points: Point[]): void;
  /** Add a corner at `index` (so `index` = 1 splits the edge between the first and the second corner). */
  insertRegionPoint(id: string, index: number, at: Point): void;
  /** Remove a corner (refused when only the minimum of 3 would be left). */
  deleteRegionPoint(id: string, index: number): void;
  /** Adds a corner at `at` (snapped), in the edge nearest to it; returns its index, or null if a corner is already there. */
  addRegionPointAt(id: string, at: Point): number | null;
  deleteRegion(id: string): void;
  /** Paint order within the layer: regions drawn later cover earlier ones. */
  moveRegionToEnd(id: string, where: "front" | "back"): void;

  updateSettings(patch: Partial<DesignSettings>): void;

  /** Collapse / unfold every column group in every table (persisted with the design). */
  setAllColumnGroupsCollapsed(collapsed: boolean): void;

  /** Table groups (named sets of tables). */
  addTableGroup(name: string, description?: string): string;
  updateTableGroup(id: string, patch: Partial<Pick<TableGroup, "name" | "description">>): void;
  /** Deleting a group leaves its tables ungrouped. */
  deleteTableGroup(id: string): void;
  setTableGroup(tableId: string, groupId: string | null): void;
}

/**
 * True when the design cannot be changed: an old version is open, the editor is in View mode, or the simulation is
 * on (it only reads the design). Every edit is refused then, and the UI offers none (no inputs, drags or editors).
 */
export function isReadOnly(s: Pick<EditorState, "viewing" | "mode" | "simulation">): boolean {
  return !!s.viewing || s.mode === "view" || s.simulation.status !== "off";
}

/** `isReadOnly` of the current state, for components. */
export const useReadOnly = () => useEditor(isReadOnly);

export const useEditor = create<EditorState>()(
  immer((set, get) => {
    let lastEditAt = 0;
    /** Persisted mutation: bumps rev and marks the document dirty. */
    /**
     * Change that is never saved or counted as an edit: view state (grid, collapsed groups, ...).
     * Allowed while an old version is open.
     */
    const transient = (fn: (s: EditorState) => void) => set((s) => { fn(s); });
    const mutate = (fn: (s: EditorState) => void, opts: { localInViewing?: boolean } = {}) =>
      set((s) => {
        // Read-only (an old version, View mode, the simulation): only `localInViewing` changes may apply (locally, never saved).
        if (isReadOnly(s)) {
          if (opts.localInViewing) fn(s);
          return;
        }
        // Undo history: remember the content before this edit (edits in quick succession share one step).
        const now = Date.now();
        if (s.undoLimit > 0 && (s.past.length === 0 || s.future.length > 0 || now - lastEditAt > UNDO_MERGE_MS)) {
          s.past.push({ meta: original(s.meta) ?? s.meta, data: original(s.data) ?? s.data });
          if (s.past.length > s.undoLimit) s.past.splice(0, s.past.length - s.undoLimit);
        }
        lastEditAt = now;
        s.future = [];
        fn(s);
        s.rev++;
        // While a save is running the status stays "saving": the follow-up save picks these changes up.
        if (s.saveStatus !== "saving") s.saveStatus = "dirty";
        s.versionInfo.changedSinceVersion = true;
        s.updatedAt = new Date().toISOString();
      });
    const table = (s: EditorState, id: string) => s.data.tables.find((t) => t.id === id);

    /** Step back (`past`) or forward (`future`) in the history. A step is a persisted change like any edit. */
    const travel = (dir: "past" | "future") => {
      const cur = get();
      if (isReadOnly(cur) || cur.undoLimit <= 0 || cur[dir].length === 0) return;
      set((s) => {
        const stack = dir === "past" ? s.past : s.future;
        const target = current(stack.pop()!);
        (dir === "past" ? s.future : s.past).push({ meta: original(s.meta) ?? s.meta, data: original(s.data) ?? s.data });
        const data = structuredClone(target.data);
        // View state is not undone: keep which column groups are collapsed (settings are not part of the design at all).
        const collapsed = new Map(s.data.tables.flatMap((t) => allGroups(t).map((g) => [g.id, g.collapsed] as const)));
        for (const t of data.tables) for (const g of allGroups(t)) g.collapsed = collapsed.get(g.id) ?? true;
        s.data = data;
        s.meta = structuredClone(target.meta);
        if (!selectionStillValid(s.selection, data)) s.selection = null;
        if (s.detailTableId && !data.tables.some((t) => t.id === s.detailTableId)) s.detailTableId = null;
        s.rev++;
        lastEditAt = 0;
        if (s.saveStatus !== "saving") s.saveStatus = "dirty";
        s.versionInfo.changedSinceVersion = true;
        s.updatedAt = new Date().toISOString();
      });
    };

    return {
      id: "",
      meta: { name: "", shortDescription: "", longDescription: "" },
      data: { tableGroups: [], tables: [], relationships: [], regions: [], scenarios: [], scenarioItems: [] },
      settings: settingsOf(DEFAULT_VIEW_OPTIONS),
      rev: 0,
      loadSeq: 0,
      saveStatus: "saved",
      selection: null,
      view: { x: 40, y: 40, zoom: 1 },
      detailTableId: null,
      scenarioFocus: null,
      focusScenarioRow: (f) =>
        set((s) => {
          const cur = s.scenarioFocus;
          const same = f && cur?.scenarioId === f.scenarioId && cur.tableId === f.tableId && cur.rowId === f.rowId;
          s.scenarioFocus = same ? null : f;
        }),
      hoverRelId: null,
      setHoverRel: (id) => set((s) => { if (s.hoverRelId !== id) s.hoverRelId = id; }),
      canvasMenu: null,
      openCanvasMenu: (menu) => set((s) => { s.canvasMenu = menu; }),
      closeCanvasMenu: () => set((s) => { if (s.canvasMenu) s.canvasMenu = null; }),
      activeLayer: "tables",
      setActiveLayer: (layer) =>
        set((s) => {
          if (s.activeLayer === layer) return;
          // The region layer is for drawing, so it is offered in Edit mode only: nothing can put the pointer there
          // while the design is read-only (View, Simulate, an old version), which would leave no way back.
          if (layer === "regions" && isReadOnly(s)) return;
          s.activeLayer = layer;
          s.selection = null;
          s.canvasMenu = null;
        }),
      panelOpen: true,
      scenarioPanelOpen: false,
      setScenarioPanelOpen: (open) => set((s) => { s.scenarioPanelOpen = open; }),
      panelCollapse: { columns: false, indexes: false, dummyData: false, groups: [] },
      setPanelCollapse: (patch) => set((s) => { Object.assign(s.panelCollapse, patch); }),
      togglePanelGroup: (gid) =>
        set((s) => {
          const g = s.panelCollapse.groups;
          s.panelCollapse.groups = g.includes(gid) ? g.filter((x) => x !== gid) : [...g, gid];
        }),
      detailTab: "structure",
      openDetailTab: (id, tab) => set((s) => { s.detailTableId = id; s.detailTab = tab; }),
      setDetailTab: (tab) => set((s) => { s.detailTab = tab; }),
      search: "",
      setSearch: (q) => set((s) => { s.search = q; }),
      versionInfo: { latest: 0, changedSinceVersion: true },
      updatedAt: new Date().toISOString(),
      viewing: null,
      mode: "edit",
      access: "owner",
      links: { self: "/", back: "/" },
      setAccess: (access, links) =>
        set((s) => {
          s.access = access;
          s.links = links;
          if (access === "view") { s.mode = "view"; s.activeLayer = "tables"; }
        }),
      setMode: (mode) =>
        set((s) => {
          if (mode === "edit" && s.access === "view") return; // shared view-only: cannot switch to editing
          s.mode = mode;
          s.canvasMenu = null;
          // The region layer is an Edit-mode thing: leaving Edit puts the pointer back on the tables.
          if (mode !== "edit" && s.activeLayer !== "tables") { s.activeLayer = "tables"; s.selection = null; }
        }),
      past: [],
      future: [],
      undoLimit: DEFAULT_UNDO_LIMIT,
      setUndoLimit: (n) =>
        set((s) => {
          s.undoLimit = normalizeUndoLimit(n, s.undoLimit);
          if (s.past.length > s.undoLimit) s.past.splice(0, s.past.length - s.undoLimit);
          if (s.future.length > s.undoLimit) s.future.splice(s.undoLimit);
        }),
      undo: () => travel("past"),
      redo: () => travel("future"),
      setVersionInfo: (v) => set((s) => { s.versionInfo = v; }),
      setPanelOpen: (open) => set((s) => { s.panelOpen = open; }),
      openDetail: (id) => set((s) => { if (id !== s.detailTableId) s.detailTab = "structure"; s.detailTableId = id; s.canvasMenu = null; }),
      simulation: { status: "off", info: null, dataRev: 0 },
      setSimulation: (patch) =>
        set((s) => {
          Object.assign(s.simulation, patch);
          if (s.simulation.status !== "off" && s.activeLayer !== "tables") { s.activeLayer = "tables"; s.selection = null; }
        }),
      bumpSimulationData: () => set((s) => { s.simulation.dataRev++; }),

      load: (d, versionInfo, viewing, viewOptions) =>
        set((s) => {
          const vo = viewOptions ?? normalizeViewOptions({ ...s.settings, panelOpen: s.panelOpen, scenarioPanelOpen: s.scenarioPanelOpen, undoLimit: s.undoLimit });
          if (versionInfo) s.versionInfo = versionInfo;
          s.viewing = viewing ?? null;
          // Another design (or version): its simulation has to be started again.
          if (s.id !== d.id || s.viewing) s.simulation = { status: "off", info: null, dataRev: 0 };
          s.id = d.id;
          s.updatedAt = d.updatedAt;
          s.meta = { name: d.name, shortDescription: d.shortDescription, longDescription: d.longDescription };
          const data = structuredClone(d.data);
          s.settings = settingsOf(vo);
          // Every diagram opens in the logical view, whatever was chosen last time: the full (physical) view is
          // something to switch to inside a diagram, never where one starts.
          s.settings.viewMode = "logical";
          // Diagrams open with their column groups collapsed (a view state, not saved with the design).
          for (const t of data.tables) for (const g of allGroups(t)) g.collapsed = true;
          s.data = data;
          s.panelOpen = vo.panelOpen;
          s.scenarioPanelOpen = vo.scenarioPanelOpen;
          s.search = "";
          s.rev = 0;
          s.past = [];
          s.future = [];
          lastEditAt = 0;
          s.undoLimit = vo.undoLimit;
          s.loadSeq++;
          s.saveStatus = "saved";
          s.selection = null;
          s.scenarioFocus = null;
          s.activeLayer = "tables";
          s.canvasMenu = null;
        }),
      setSaveStatus: (st) => set((s) => { s.saveStatus = st; }),
      setView: (v) => set((s) => { Object.assign(s.view, v); }),
      select: (sel) => set((s) => { s.selection = sel; }),
      selectTables: (ids) =>
        set((s) => {
          const valid = ids.filter((id, i) => ids.indexOf(id) === i && s.data.tables.some((t) => t.id === id));
          s.selection = valid.length === 0 ? null : valid.length === 1 ? { type: "table", id: valid[0] } : { type: "tables", ids: valid };
        }),
      toggleTableSelection: (id) =>
        set((s) => {
          const cur = selectedTableIds(s.selection);
          const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
          s.selection = next.length === 0 ? null : next.length === 1 ? { type: "table", id: next[0] } : { type: "tables", ids: next };
        }),
      selectAllTables: () =>
        set((s) => {
          const ids = s.data.tables.map((t) => t.id);
          s.selection = ids.length === 0 ? null : ids.length === 1 ? { type: "table", id: ids[0] } : { type: "tables", ids };
        }),
      setMeta: (m) => mutate((s) => { Object.assign(s.meta, m); }),
      replaceAll: (data, meta) =>
        mutate((s) => {
          s.data = data;
          if (meta) Object.assign(s.meta, Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined)));
          s.selection = null;
        }),

      addTable: (x, y) => {
        const t = newTable({ x: snapPos(x), y: snapPos(y), name: "", color: "" });
        let id = t.id;
        mutate((s) => {
          let n = s.data.tables.length + 1;
          while (s.data.tables.some((o) => o.name === `table_${n}`)) n++;
          t.name = `table_${n}`;
          t.color = s.settings.defaultTableColor;
          s.data.tables.push(t);
          s.selection = { type: "table", id };
        });
        return id;
      },
      updateTable: (id, patch) => mutate((s) => { const t = table(s, id); if (t) Object.assign(t, patch); }),
      moveTable: (id, x, y) => mutate((s) => { const t = table(s, id); if (t) { t.x = snapPos(x); t.y = snapPos(y); } }),
      moveTables: (entries) =>
        mutate((s) => {
          for (const e of entries) { const t = table(s, e.id); if (t) { t.x = snapPos(e.x); t.y = snapPos(e.y); } }
        }),
      updateTables: (ids, patch) => mutate((s) => { for (const id of ids) { const t = table(s, id); if (t) Object.assign(t, patch); } }),
      setTablesGroup: (ids, groupId) => mutate((s) => { for (const id of ids) { const t = table(s, id); if (t) t.groupId = groupId; } }),
      deleteTables: (ids) =>
        mutate((s) => {
          const gone = new Set(ids);
          s.data.tables = s.data.tables.filter((t) => !gone.has(t.id));
          s.data.relationships = s.data.relationships.filter((r) => !gone.has(r.fromTableId) && !gone.has(r.toTableId));
          s.selection = null;
        }),
      deleteTable: (id) =>
        mutate((s) => {
          s.data.tables = s.data.tables.filter((t) => t.id !== id);
          s.data.relationships = s.data.relationships.filter((r) => r.fromTableId !== id && r.toTableId !== id);
          s.selection = null;
        }),

      duplicateTable: (id) => {
        let copyId: string | null = null;
        mutate((s) => {
          const t = table(s, id);
          if (!t) return;
          const taken = new Set(s.data.tables.map((x) => x.name.trim().toLowerCase()));
          const copy: TableModel = {
            ...structuredClone(current(t) ?? t),
            id: uid("tbl"),
            name: copyName(t.name, (n) => taken.has(n.trim().toLowerCase())),
            // Beside the original, one grid square down and to the right, so the copy is visible and not on top of it.
            x: t.x + PLACE_GRID, y: t.y + PLACE_GRID,
            items: [],
            indexes: [],
            // A dummy row's (txNo, subTxNo) names one step of one story: copying them would use each pair twice.
            dummyRows: [],
          };
          const idMap = new Map<string, string>();
          copy.items = copyItems(structuredClone(current(t)?.items ?? t.items), idMap);
          // Indexes come along, pointing at the copy's own columns.
          for (const ix of t.indexes) {
            const columnIds = ix.columnIds.map((c) => idMap.get(c)).filter((c): c is string => !!c);
            if (columnIds.length === ix.columnIds.length) copy.indexes.push({ ...newIndex(), ...structuredClone(current(ix) ?? ix), id: uid("idx"), columnIds });
          }
          s.data.tables.push(copy);
          s.selection = { type: "table", id: copy.id };
          copyId = copy.id;
        });
        return copyId;
      },

      addColumn: (tableId, groupId, place) => {
        const c = newColumn({ name: "column" });
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const all = allColumns(t);
          let n = all.length + 1;
          while (all.some((o) => o.name === `column_${n}`)) n++;
          c.name = `column_${n}`;
          const g = groupId ? findGroup(t, groupId) : undefined;
          insertAt(g ? g.items : t.items, c, place);
        });
        return c.id;
      },
      updateColumn: (tableId, colId, patch) =>
        mutate((s) => {
          const c = findColumn(table(s, tableId), colId);
          if (c) Object.assign(c, patch);
        }),
      deleteColumn: (tableId, colId) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          if (!findColumn(t, colId)) return;
          detachItem(t, colId);
          pruneIndexes(t);
          pruneDummyValues(t);
          pruneRelationships(s.data);
        }),
      duplicateColumn: (tableId, colId) => {
        let copyId: string | null = null;
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const at = locateItem(t, colId);
          const original = at?.list[at.index];
          if (!at || !original || original.kind !== "column") return;
          const taken = columnNamesOf(t.items);
          const copy: Column = {
            ...asPlainCopy(structuredClone(current(original) ?? original)),
            id: uid("col"),
            name: copyName(original.name, (n) => taken.has(n.trim().toLowerCase())),
          };
          at.list.splice(at.index + 1, 0, copy);
          copyId = copy.id;
        });
        return copyId;
      },

      addIndex: (tableId, init = {}) => {
        const ix = newIndex(init);
        mutate((s) => { table(s, tableId)?.indexes.push(ix); });
        return ix.id;
      },
      updateIndex: (tableId, indexId, patch) =>
        mutate((s) => {
          const t = table(s, tableId);
          const ix = t?.indexes.find((x) => x.id === indexId);
          if (!t || !ix) return;
          Object.assign(ix, patch);
          if (patch.columnIds) ix.columnIds = ix.columnIds.filter((id, i, a) => a.indexOf(id) === i && !!findColumn(t, id));
        }),
      deleteIndex: (tableId, indexId) =>
        mutate((s) => { const t = table(s, tableId); if (t) t.indexes = t.indexes.filter((x) => x.id !== indexId); }),
      setPrimaryKey: (tableId, columnIds) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const want = new Set(columnIds);
          for (const c of allColumns(t)) {
            const pk = want.has(c.id);
            c.primaryKey = pk;
            if (pk) c.notNull = true;
          }
        }),
      moveColumn: (tableId, colId, dir) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const at = locateItem(t, colId);
          if (!at) return;
          const { list, index } = at;
          const to = index + dir;
          if (to < 0 || to >= list.length) return;
          [list[index], list[to]] = [list[to], list[index]];
        }),
      moveNode: (tableId, nodeId, containerId, beforeId) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t || beforeId === nodeId || containerId === nodeId) return;
          const from = locateItem(t, nodeId);
          if (!from) return;
          const node = from.list[from.index];
          const target = containerId ? findGroup(t, containerId) : undefined;
          if (containerId && !target) return;
          // A group cannot go into itself or into one of its own sub-groups.
          if (target && node.kind === "group" && (target.id === node.id || itemGroups(node.items).some((g) => g.id === target.id))) return;
          detachItem(t, nodeId);
          const list: TableItem[] = target ? target.items : t.items;
          const at = beforeId ? list.findIndex((x) => x.id === beforeId) : -1;
          list.splice(at < 0 ? list.length : at, 0, node);
        }),
      moveColumnToGroup: (tableId, colId, groupId) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const col = findColumn(t, colId);
          if (!col) return;
          const copy = { ...col };
          detachItem(t, colId);
          const g = groupId ? findGroup(t, groupId) : undefined;
          (g ? g.items : t.items).push(copy);
        }),

      addGroup: (tableId, parentId = null, place) => {
        const g = newGroup();
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const all = allGroups(t);
          let n = all.length + 1;
          while (all.some((o) => o.name === `group_${n}`)) n++;
          g.name = `group_${n}`;
          const parent = parentId ? findGroup(t, parentId) : undefined;
          insertAt(parent ? parent.items : t.items, g, place);
        });
        return g.id;
      },
      updateGroup: (tableId, groupId, patch) => {
        const apply = (s: EditorState) => {
          const g = findGroup(table(s, tableId), groupId);
          if (g) Object.assign(g, patch);
        };
        // Collapsing is view state: not an edit, not saved.
        if (Object.keys(patch).every((k) => k === "collapsed")) transient(apply);
        else mutate(apply);
      },
      deleteGroup: (tableId, groupId) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const at = locateItem(t, groupId);
          const g = at?.list[at.index];
          if (!at || !g || g.kind !== "group") return;
          at.list.splice(at.index, 1, ...g.items);
        }),
      duplicateGroup: (tableId, groupId) => {
        let copyId: string | null = null;
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const at = locateItem(t, groupId);
          const original = at?.list[at.index];
          if (!at || !original || original.kind !== "group") return;
          const groupNames = new Set(allGroups(t).map((g) => g.name.trim().toLowerCase()));
          const columnNames = columnNamesOf(t.items);
          const copy = {
            ...structuredClone(current(original) ?? original),
            id: uid("grp"),
            name: copyName(original.name, (n) => groupNames.has(n.trim().toLowerCase())),
            // The copy lands in the same table, where column names have to stay unique.
            items: copyItems(structuredClone(current(original)?.items ?? original.items), new Map(), (c) => {
              const name = copyName(c.name, (n) => columnNames.has(n.trim().toLowerCase()));
              columnNames.add(name.trim().toLowerCase());
              return name;
            }),
          };
          at.list.splice(at.index + 1, 0, copy);
          copyId = copy.id;
        });
        return copyId;
      },

      moveItem: (tableId, itemId, dir) =>
        mutate((s) => {
          const t = table(s, tableId);
          if (!t) return;
          const at = locateItem(t, itemId);
          if (!at) return;
          const { list, index } = at;
          const to = index + dir;
          if (to < 0 || to >= list.length) return;
          [list[index], list[to]] = [list[to], list[index]];
        }),

      addDummyRow: (tableId, init = {}) => {
        const r = newDummyRow(init);
        mutate((s) => { const t = table(s, tableId); if (t) (t.dummyRows ??= []).push(r); });
        return r.id;
      },
      updateDummyRow: (tableId, rowId, patch) =>
        mutate((s) => { const r = table(s, tableId)?.dummyRows.find((x) => x.id === rowId); if (r) Object.assign(r, patch); }),
      setDummyValue: (tableId, rowId, columnId, value) =>
        mutate((s) => {
          const r = table(s, tableId)?.dummyRows.find((x) => x.id === rowId);
          if (!r) return;
          if (value === "") delete r.values[columnId];
          else r.values[columnId] = value;
        }),
      deleteDummyRow: (tableId, rowId) =>
        mutate((s) => { const t = table(s, tableId); if (t) t.dummyRows = t.dummyRows.filter((x) => x.id !== rowId); }),

      addScenario: (groupId = null) => {
        const sc = newScenario();
        mutate((s) => {
          s.data.scenarios ??= [];
          s.data.scenarioItems ??= [];
          sc.number = s.data.scenarios.reduce((m, x) => Math.max(m, x.number), 0) + 1;
          s.data.scenarios.push(sc);
          const g = groupId ? findScenarioGroup(s.data, groupId) : undefined;
          (g ? g.items : s.data.scenarioItems).push({ kind: "scenario", id: sc.id });
        });
        return sc.id;
      },
      updateScenario: (id, patch) =>
        mutate((s) => {
          const sc = s.data.scenarios.find((x) => x.id === id);
          if (!sc) return;
          Object.assign(sc, patch);
          if (patch.transactionNos) sc.transactionNos = [...new Set(patch.transactionNos)].sort((a, b) => a - b);
        }),
      deleteScenario: (id) =>
        mutate((s) => {
          s.data.scenarios = s.data.scenarios.filter((x) => x.id !== id);
          detachScenarioNode(s.data.scenarioItems ?? [], id);
          if (s.selection?.type === "scenario" && s.selection.id === id) s.selection = null;
        }),
      addScenarioGroup: (parentId = null) => {
        const g = newScenarioGroup();
        mutate((s) => {
          s.data.scenarioItems ??= [];
          const p = parentId ? findScenarioGroup(s.data, parentId) : undefined;
          (p ? p.items : s.data.scenarioItems).push(g);
        });
        return g.id;
      },
      updateScenarioGroup: (id, patch) =>
        mutate((s) => {
          const g = findScenarioGroup(s.data, id);
          if (!g) return;
          if (patch.name !== undefined) g.name = patch.name;
          if (patch.description !== undefined) g.description = patch.description;
        }),
      deleteScenarioGroup: (id) =>
        mutate((s) => {
          const at = locateScenarioNode(s.data.scenarioItems ?? [], id);
          const g = at?.list[at.index];
          if (!at || !g || g.kind !== "group") return;
          at.list.splice(at.index, 1, ...g.items);
          if (s.selection?.type === "scenarioGroup" && s.selection.id === id) s.selection = null;
        }),
      moveScenarioNode: (nodeId, containerId, beforeId) =>
        mutate((s) => {
          const items = (s.data.scenarioItems ??= []);
          if (beforeId === nodeId || containerId === nodeId) return;
          const from = locateScenarioNode(items, nodeId);
          if (!from) return;
          const node = from.list[from.index];
          const target = containerId ? findScenarioGroup(s.data, containerId) : undefined;
          if (containerId && !target) return;
          // A group cannot go into itself or into one of its own sub-groups.
          if (target && node.kind === "group" && scenarioGroups(node.items).some((g) => g.id === target.id)) return;
          from.list.splice(from.index, 1);
          const list = target ? target.items : items;
          const at = beforeId ? list.findIndex((x) => x.id === beforeId) : -1;
          list.splice(at < 0 ? list.length : at, 0, node);
        }),

      setForeignKey: (tableId, colId, target) =>
        mutate((s) => {
          s.data.relationships = s.data.relationships.filter(
            (r) => !(r.fromTableId === tableId && r.fromColumnId === colId),
          );
          if (target) {
            s.data.relationships.push(
              newRelationship({ fromTableId: tableId, fromColumnId: colId, toTableId: target.tableId, toColumnId: target.columnId }),
            );
          }
        }),
      updateRelationship: (id, patch) =>
        mutate((s) => { const r = s.data.relationships.find((x) => x.id === id); if (r) Object.assign(r, patch); }),
      deleteRelationship: (id) =>
        mutate((s) => {
          s.data.relationships = s.data.relationships.filter((r) => r.id !== id);
          s.selection = null;
        }),

      addRegion: (points) => {
        const clean = cleanPoints(points);
        if (clean.length < MIN_REGION_POINTS) return null;
        const r = newRegion({ points: clean });
        mutate((s) => {
          s.data.regions ??= [];
          let n = s.data.regions.length + 1;
          while (s.data.regions.some((o) => o.label === `Region ${n}`)) n++;
          r.label = `Region ${n}`;
          // Each new region gets the next colour of the palette, so neighbouring regions differ by default.
          r.color = REGION_COLORS[s.data.regions.length % REGION_COLORS.length];
          s.data.regions.push(r);
          s.selection = { type: "region", id: r.id };
        });
        // Read-only: nothing was added, so there is no id to return.
        return get().data.regions.some((x) => x.id === r.id) ? r.id : null;
      },
      updateRegion: (id, patch) =>
        mutate((s) => { const r = s.data.regions.find((x) => x.id === id); if (r) Object.assign(r, patch); }),
      setRegionPoints: (id, points) =>
        mutate((s) => {
          const r = s.data.regions.find((x) => x.id === id);
          if (!r) return;
          const snapped = snapPoints(points);
          if (snapped.length < MIN_REGION_POINTS) return;
          r.points = snapped;
        }),
      insertRegionPoint: (id, index, at) =>
        mutate((s) => {
          const r = s.data.regions.find((x) => x.id === id);
          if (!r) return;
          const i = Math.min(r.points.length, Math.max(0, index));
          r.points.splice(i, 0, { x: snapPos(at.x), y: snapPos(at.y) });
        }),
      addRegionPointAt: (id, at) => {
        const r = get().data.regions.find((x) => x.id === id);
        const next = r && withCornerAt(r.points, at);
        if (!next) return null;
        mutate((s) => { const x = s.data.regions.find((y) => y.id === id); if (x) x.points = next.points; });
        return next.index;
      },
      deleteRegionPoint: (id, index) =>
        mutate((s) => {
          const r = s.data.regions.find((x) => x.id === id);
          if (!r || r.points.length <= MIN_REGION_POINTS || index < 0 || index >= r.points.length) return;
          r.points.splice(index, 1);
        }),
      deleteRegion: (id) =>
        mutate((s) => {
          s.data.regions = s.data.regions.filter((r) => r.id !== id);
          if (s.selection?.type === "region" && s.selection.id === id) s.selection = null;
        }),
      moveRegionToEnd: (id, where) =>
        mutate((s) => {
          const i = s.data.regions.findIndex((r) => r.id === id);
          if (i < 0) return;
          const [r] = s.data.regions.splice(i, 1);
          if (where === "front") s.data.regions.push(r);
          else s.data.regions.unshift(r);
        }),

      updateSettings: (patch) => {
        // Diagram settings are software-wide (saved by EditorTemplate for every diagram), never an edit of this design.
        const view = pickViewSettings(patch);
        if (Object.keys(view).length) transient((s) => { Object.assign(s.settings, view); });
      },

      setAllColumnGroupsCollapsed: (collapsed) =>
        transient((s) => {
          for (const t of s.data.tables) for (const g of allGroups(t)) g.collapsed = collapsed;
        }),

      addTableGroup: (name, description = "") => {
        const g = newTableGroup({ name: name.trim() || "group", description });
        mutate((s) => { s.data.tableGroups.push(g); });
        return g.id;
      },
      updateTableGroup: (id, patch) =>
        mutate((s) => { const g = s.data.tableGroups.find((x) => x.id === id); if (g) Object.assign(g, patch); }),
      deleteTableGroup: (id) =>
        mutate((s) => {
          s.data.tableGroups = s.data.tableGroups.filter((g) => g.id !== id);
          for (const t of s.data.tables) if (t.groupId === id) t.groupId = null;
        }),
      setTableGroup: (tableId, groupId) =>
        mutate((s) => { const t = table(s, tableId); if (t) t.groupId = groupId; }),
    };
  }),
);

export { GRID, PLACE_GRID } from "@/domain/grid";
