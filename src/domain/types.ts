export interface Point {
  x: number;
  y: number;
}

export type RefAction = "NO ACTION" | "CASCADE" | "SET NULL" | "SET DEFAULT" | "RESTRICT";
export const REF_ACTIONS: RefAction[] = ["NO ACTION", "CASCADE", "SET NULL", "SET DEFAULT", "RESTRICT"];

export interface Column {
  kind: "column";
  id: string;
  name: string;
  /** Full data type text, e.g. `VARCHAR(255)`. */
  dataType: string;
  primaryKey: boolean;
  notNull: boolean;
  unique: boolean;
  autoIncrement: boolean;
  defaultValue: string;
  check: string;
  description: string;
  /** Comma separated allowed values (rendered as an enum). */
  enumValues: string;
  /** Whether the column is shown in the "logical" view. */
  logicalErd: boolean;
}

export interface ColumnGroup {
  kind: "group";
  id: string;
  name: string;
  description: string;
  collapsed: boolean;
  /** Ordered: its columns and sub-groups (groups may contain groups), in display order. */
  items: TableItem[];
}

export type TableItem = Column | ColumnGroup;

/** A named set of tables (a "subject area"); unrelated to column groups inside a table. */
export interface TableGroup {
  id: string;
  name: string;
  description: string;
}

/**
 * A secondary index of a table. With `unique` it is also a (possibly composite) unique constraint:
 * the combination of the columns must be unique. Column order matters (it is the index key order).
 */
export interface TableIndex {
  id: string;
  /** Empty = a name is generated on export (`idx_<table>_<columns>` / `uq_...`). */
  name: string;
  /** Ordered ids of the indexed columns (all belong to the same table). Never empty. */
  columnIds: string[];
  unique: boolean;
}

export interface TableModel {
  id: string;
  name: string;
  /** One-line summary: the only description the diagram (canvas) shows. */
  shortDescription: string;
  /** The detailed description (shown in the table view, the data dictionary and the SQL export). */
  description: string;
  color: string;
  /** Table group this table belongs to (id into `DesignData.tableGroups`), or null. */
  groupId: string | null;
  x: number;
  y: number;
  /** Used when `autoWidth` is false. */
  width: number;
  /** Auto: the table grows with its content. Fixed: `width` is used. */
  autoWidth: boolean;
  /** Ordered: ungrouped columns and groups, in display order. */
  items: TableItem[];
  /** Secondary indexes / composite unique constraints. (The primary key is the set of columns flagged `primaryKey`.) */
  indexes: TableIndex[];
  /** Hand-written sample rows (in entry order). */
  dummyRows: DummyRow[];
}

/**
 * One row of dummy (sample) data. The transaction numbers are typed by the user, because only they know the intended
 * order: every new piece of work gets the next transaction number; rows written together in one ACID transaction share
 * the transaction number and are told apart (and ordered) by the sub-transaction number.
 */
export interface DummyRow {
  id: string;
  /** null = not entered yet. */
  txNo: number | null;
  subTxNo: number | null;
  /** Short name of the step, e.g. "Open savings account" ("" = none). */
  name: string;
  /** What this row stands for / why it is written ("" = none). */
  description: string;
  /** What the step does to the table: insert a row (create), change one (update) or remove one (delete). */
  action: DummyAction;
  /**
   * For update / delete: which row(s) it changes, as an SQL condition without WHERE, e.g. `id = 100`
   * ("" = none; ignored for create). `col = value` terms joined by AND are understood (used to find the row's earlier state).
   */
  where: string;
  /**
   * Value per column id, as typed. Missing / "" = NULL for create; for update, the new values of the columns it sets
   * (missing = unchanged); for delete, optional.
   */
  values: Record<string, string>;
}

export type DummyAction = "create" | "update" | "delete";
export const DUMMY_ACTIONS: readonly DummyAction[] = ["create", "update", "delete"];

/**
 * A named story made of transactions (by transaction number of the dummy data). Where it sits (its group, its
 * position) is not stored here: `DesignData.scenarioItems` holds the ordered tree, with a `ScenarioRef` for it.
 */
export interface Scenario {
  id: string;
  /** Unique among the scenarios of a design. */
  number: number;
  name: string;
  description: string;
  /** Transaction numbers in the scenario (kept sorted, no duplicates). */
  transactionNos: number[];
}

/** A scenario's place in the scenario tree: points to `DesignData.scenarios[].id`. Every scenario has exactly one. */
export interface ScenarioRef {
  kind: "scenario";
  id: string;
}

/**
 * A titled set of scenarios (e.g. "Onboarding"). Like a column group: it holds an ordered list of scenarios and
 * sub-groups (groups may contain groups), in display order.
 */
export interface ScenarioGroup {
  kind: "group";
  id: string;
  /** The group's title. */
  name: string;
  description: string;
  items: ScenarioNode[];
}

export type ScenarioNode = ScenarioRef | ScenarioGroup;

/**
 * A background region: an irregular polygon drawn on its own layer between the blank canvas and the tables, to mark
 * an area of the diagram ("Billing", "Read model", ...). It is a free shape, not tied to any table: tables that happen
 * to sit inside it are not members of it and nothing about them changes.
 *
 * `color` is the one colour of the shape: the body and the border are both drawn in it, each with its own translucency
 * (`fillOpacity` / `strokeOpacity`), so the diagram underneath stays readable through the region.
 */
/**
 * Where a region's label sits when it is not in the middle. The two sides work differently, because they are asked
 * for different things:
 *  - **outside**: the label belongs to the outline — it is placed `distance` px along it from the first corner (in
 *    corner order, wrapping at the end) and held clear of the edge, never drawn across it;
 *  - **inside**: the region is the label's own space, so it may sit anywhere in it. The spot is an offset from the
 *    region's middle, which is what makes it travel with the region when that is moved or reshaped.
 */
export type RegionLabelPlacement =
  | { side: "outside"; distance: number }
  | { side: "inside"; dx: number; dy: number };

export interface Region {
  id: string;
  /** Short title drawn on the region ("" = none). */
  label: string;
  /** Free text about the region ("" = none); drawn under the label only when `showDescription` is on. */
  description: string;
  /**
   * Show the description on the diagram, under the label. The two then sit together in a **box**, so the sentence has
   * something to stand on; with it off the label floats on its own, unboxed. A region's own choice — the diagram-wide
   * "Show descriptions" setting is about tables and columns.
   */
  showDescription: boolean;
  /**
   * The corners, in drawing order (world coordinates, snapped to the grid). The polygon is always closed:
   * the last corner connects back to the first one, so the shape never has to be closed by hand. Never fewer than 3.
   */
  points: Point[];
  /** The region's colour (`#rrggbb`), used for both the body and the border. */
  color: string;
  /** Translucency of the body, 0 (invisible) .. 1 (opaque). */
  fillOpacity: number;
  /** Translucency of the border, 0 .. 1. */
  strokeOpacity: number;
  /** Border width in world px (0 = no border). */
  strokeWidth: number;
  /**
   * Manual label position: dragged along the region's outline, inside it or outside it (see `RegionLabelPlacement`).
   * null = automatic, which is the middle of the region.
   */
  labelPos: RegionLabelPlacement | null;
}

export interface LabelPlacement {
  from: "start" | "end";
  distance: number;
}

/** A foreign key: `from` (child, holds the FK) references `to` (parent). */
export interface Relationship {
  id: string;
  fromTableId: string;
  fromColumnId: string;
  toTableId: string;
  toColumnId: string;
  onDelete: RefAction;
  onUpdate: RefAction;
  /** Free-text annotation drawn on the line. */
  label: string;
  /** Manual offset (in grid cells) of the middle segment of the line. */
  bend: number;
  /**
   * Which side a "C" shaped line (both ends on the same side, because the tables overlap horizontally) loops around.
   * Absent = right. Ignored when the tables sit side by side, where the line joins facing sides automatically.
   */
  loopSide?: "left" | "right";
  /** Which way this label reads along the line (the pointed end of its box). Absent = the design setting `labelDirection`. */
  labelDirection?: LabelDirection;
  /**
   * Manual label position: the centre of the label box lies on the line, `distance` px along it from the line's
   * start (the foreign-key table) or end (the referenced table) — whichever was nearer when it was placed.
   * Measuring from an end keeps the label next to that end when the line gets longer / shorter.
   * null = automatic (the middle of the line, kept clear of tables).
   */
  labelPos: LabelPlacement | null;
}

export type LabelDirection = "parent-to-child" | "child-to-parent";

export type ViewMode = "full" | "logical";

/** Column properties that always make a column appear in the logical view. */
export type LogicalProp = "pk" | "fk" | "nn" | "uq" | "ai";
export const LOGICAL_PROPS: { key: LogicalProp; label: string; title: string }[] = [
  { key: "pk", label: "PK", title: "Primary key" },
  { key: "fk", label: "FK", title: "Foreign key" },
  { key: "nn", label: "NN", title: "Not null" },
  { key: "uq", label: "UQ", title: "Unique" },
  { key: "ai", label: "AI", title: "Identity / auto increment" },
];

/**
 * The diagram settings. They are application-wide (one set for the whole app, stored in `app_settings`),
 * never part of a design: `DesignData` and the JSON protocol do not carry them.
 */
export interface DesignSettings {
  /**
   * Columns with any of these properties are shown in the logical view even when their own
   * "logical" flag is off.
   */
  logicalMandatory: LogicalProp[];
  viewMode: ViewMode;
  cornerRadius: number;
  lineWidth: number;
  lineColor: string;
  /** Length (px) of the straight stub leaving a table before the line may turn. */
  stubLength: number;
  showGrid: boolean;
  /**
   * Dim the rest of the canvas while something **picked on the diagram** — a table, or a column / group in one — is
   * selected: the "spotlight" that makes the selection stand out. Off = picking on the diagram dims nothing.
   * It does not govern a focused scenario step: clicking a step in the Scenarios panel always dims the rest.
   */
  dimOnSelect: boolean;
  /**
   * How dark that dimming is, 0 (invisible) .. `MAX_DIM_STRENGTH`. It never goes beyond half, because the canvas
   * underneath has to stay readable: the point is to push the rest back, not to hide it.
   */
  dimStrength: number;
  showMarkers: boolean;
  showLabels: boolean;
  /**
   * Which way relationship labels read by default (the pointed end of the label box faces the table it reads towards):
   * "parent-to-child" = `parent |label> child`, "child-to-parent" = `parent <label| child`. A relationship can override it.
   */
  labelDirection: LabelDirection;
  /** Show extra column attributes (not null, unique, enum, ...) on the diagram. */
  showAttributes: boolean;
  /** Show table / group / column descriptions on the diagram. */
  showDescriptions: boolean;
  /** Show columns as if column groups did not exist (flat list, collapse state ignored). */
  hideGroups: boolean;
  defaultTableColor: string;
  /** Animate view changes (e.g. the canvas gliding to a table brought into view) instead of jumping. */
  animations: boolean;
  /** Table view: left indent (px) of a column group's content, per nesting level. */
  groupIndent: number;
  /**
   * How far a region's label is held clear of the region's outline (px), on top of the border's own width. It is never
   * drawn on the outline, so this is the breathing space between the two.
   */
  regionLabelGap: number;
}

export interface DesignData {
  tableGroups: TableGroup[];
  tables: TableModel[];
  /** Background regions (the polygon layer), in paint order: later ones are drawn over earlier ones. */
  regions: Region[];
  relationships: Relationship[];
  /** The scenarios' content (number, name, transactions); their order and grouping are in `scenarioItems`. */
  scenarios: Scenario[];
  /** Ordered tree of scenario groups and scenario refs (top level first), like a table's `items`. */
  scenarioItems: ScenarioNode[];
}

export interface DesignMeta {
  name: string;
  shortDescription: string;
  longDescription: string;
}

export interface Design extends DesignMeta {
  id: string;
  data: DesignData;
  createdAt: string;
  updatedAt: string;
}

export interface DesignSummary extends DesignMeta {
  id: string;
  tableCount: number;
  createdAt: string;
  updatedAt: string;
}

/** A virtual folder on the home page. Folders nest (parentId); designs are placed in them by FolderTreeData.placements. */
export interface Folder {
  id: string;
  name: string;
  /** Optional free text about what the folder holds ('' when none). */
  description: string;
  /** null = top level. */
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The home page folder tree, kept apart from the designs: folders, and which folder each design id is placed in. */
export interface FolderTreeData {
  folders: Folder[];
  /** designId → folderId. Designs not listed are at the top level. */
  placements: Record<string, string>;
}

export interface DesignVersionSummary {
  version: number;
  note: string;
  name: string;
  tableCount: number;
  createdAt: string;
}

export interface DesignVersion extends DesignVersionSummary, DesignMeta {
  designId: string;
  data: DesignData;
}

/** An old version opened (read-only) in the designer. */
export interface ViewingVersion {
  version: number;
  createdAt: string;
  note: string;
}

/** Version state of a design as shown in the editor. */
export interface VersionInfo {
  /** Highest saved version number (0 = none yet). */
  latest: number;
  /** True when the latest edit state differs from (is newer than) the latest version. */
  changedSinceVersion: boolean;
}
