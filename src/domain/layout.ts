import { DEFAULT_SETTINGS, GRID, PLACE_GRID, snap } from "./factory";
import { textWidth, wrapText } from "./textMetrics";
import { allColumns, indexName, isUniqueColumn, itemColumns } from "./model";
import type { Column, ColumnGroup, DesignData, DesignSettings, TableItem, TableModel } from "./types";

export const HEADER_H = 40;
export const LINE_H = 14;
/** Default indent (px) per nesting level of group content in the table detail view (setting `groupIndent`). */
export const DETAIL_INDENT = 16;
const KEY_MIN = 30;
const MIN_WIDTH = 160;
const CELL_PAD = 12; // 6px each side
const DESC_MIN = 80;

/** Row height for `lines` text lines: padding + lines, rounded up to the grid. */
export const rowHeight = (lines: number, pad = 16) => Math.ceil((Math.max(1, lines) * LINE_H + pad) / GRID) * GRID;

/** Diagram (`grid` layout): every part of a table is a whole number of canvas squares high (at least one). */
export const SQUARE = PLACE_GRID;
const squares = (px: number) => Math.max(1, Math.ceil(px / SQUARE)) * SQUARE;
/** Line height of the table name in the header. */
export const HEADER_LINE_H = 18;
/** Top padding that centres `lines` text lines in a row `height` px high. */
const centred = (height: number, lines: number, lineH = LINE_H) => Math.max(0, Math.floor((height - lines * lineH) / 2));

export type LayoutRow =
  /** The table's descriptions: `lines` = the short one; `longLines` = the detailed one (table view only, else empty). */
  | { type: "tabledesc"; id: string; top: number; height: number; lines: string[]; longLines: string[]; padTop?: number }
  | {
      type: "group"; id: string; top: number; height: number; collapsed: boolean; hiddenCount: number; descLines: string[];
      /** `grid` layout: space above the first text line, from the row top (it centres the text). Else the renderer's default. */
      padTop?: number;
      /** Number of enclosing groups shown (0 = a table-level group). */
      depth: number;
      /** The enclosing group shown, if any. */
      parentId?: string;
    }
  | {
      type: "column"; id: string; top: number; height: number;
      /** The (innermost) group shown around the column, if any. */
      groupId?: string;
      /** Number of enclosing groups shown (0 = not in a group). */
      depth: number;
      /** Key cell, one line each: PK, FK, then the UQ / NN / AI tags. */
      pk: boolean; fk: boolean; tags: string[];
      /** Text of the primary-key label: "PK", or "PK1", "PK2", ... for the members of a composite primary key. */
      pkLabel: string;
      descLines: string[];
      /** Enum values packed into lines of pills (shown under the description, or in the enum column). */
      enumLines: string[][];
      /** Extra lines (references, default, check) for the detail column. */
      detailLines: string[];
      /** `grid` layout: space above the first text line (it centres the text). Else the renderer's default. */
      padTop?: number;
    }
  | { type: "empty"; id: string; top: number; height: number };

export interface TableLayout {
  width: number;
  height: number;
  /** Height of the header, and the table name in lines (more than one only when a fixed-width table is too narrow). */
  headerHeight: number;
  headerLines: string[];
  /**
   * The diagram's layout (`grid` option): rows are whole canvas squares high, text is centred in them, and a column's
   * key cell (PK / FK / UQ NN …) is one line instead of a stack.
   */
  grid: boolean;
  rows: LayoutRow[];
  /** Widths of the tabular columns (0 = column not shown). They sum to `width`. */
  cols: { key: number; name: number; type: number; desc: number; enum: number; details: number };
  /** Y offset (relative to table top, on the grid) where a line attaches for a column id. */
  anchorY: Record<string, number>;
}

export type LayoutOptions = Pick<DesignSettings, "viewMode" | "showDescriptions" | "showAttributes"> & Partial<Pick<DesignSettings, "logicalMandatory" | "hideGroups">> & {
  /** Ignore logical view and collapsed groups (used by the table detail dialog). */
  expandAll?: boolean;
  /** Add a details column with foreign-key target, default and check (detail dialog). */
  detail?: boolean;
  /** columnId -> "table.column" text for foreign keys (only used with `detail`). */
  refs?: Record<string, string>;
  /** Columns that are foreign keys (they get an "FK" line in the key cell). */
  fkColumnIds?: string[];
  /** Cap for the auto-sized description width. */
  maxDescWidth?: number;
  /**
   * "inline" (default, canvas): description lines, then enum value pills, under the column name.
   * "column" (detail dialog): description and enum values each get their own column.
   */
  descriptionStyle?: "inline" | "column";
  /** Explicit set of collapsed group ids (overrides each group's own `collapsed` flag). */
  collapsedIds?: string[];
  /** Minimum widths of the name / type cells (inline editing in the detail view needs room for its inputs). */
  minWidths?: { name?: number; type?: number };
  /** Ids of columns / groups to show although the logical view or "Hide groups" would leave them out (search matches). */
  revealIds?: string[];
  /**
   * Indent (px) per nesting level of the content of a group (detail view). The name cell holds it: names move
   * right with their depth, the type and later cells stay aligned. 0 / omitted (canvas): no indent.
   */
  indent?: number;
  /**
   * Size everything in whole canvas squares (`SQUARE`, the placement grid): header, descriptions, column and group
   * rows. On for the diagram; `tableLayout` turns it off for the detail view.
   */
  grid?: boolean;
};

const TAG_FONT = 9;
const pillWidth = (t: string) => textWidth(t, TAG_FONT, { bold: true }) + 8 + 3;

/** columnId -> the kinds of index the column takes part in: single-column unique "UQ", multi-column unique "CK" (composite), any other "IX". */
function indexKinds(table: TableModel): Map<string, Set<"UQ" | "CK" | "IX">> {
  const m = new Map<string, Set<"UQ" | "CK" | "IX">>();
  for (const ix of table.indexes ?? []) {
    for (const id of ix.columnIds) {
      const s = m.get(id) ?? new Set();
      s.add(!ix.unique ? "IX" : ix.columnIds.length === 1 ? "UQ" : "CK");
      m.set(id, s);
    }
  }
  return m;
}

function tagsOf(c: Column, o: LayoutOptions, kinds: Map<string, Set<"UQ" | "CK" | "IX">>): string[] {
  if (!o.showAttributes) return [];
  const t: string[] = [];
  const k = kinds.get(c.id);
  if (c.unique || k?.has("UQ")) t.push("UQ");
  if (k?.has("CK")) t.push("CK");
  if (k?.has("IX")) t.push("IX");
  if (c.notNull && !c.primaryKey) t.push("NN");
  if (c.autoIncrement) t.push("AI");
  return t;
}

const enumOf = (c: Column, o: LayoutOptions): string[] =>
  o.showAttributes ? c.enumValues.split(",").map((v) => v.trim()).filter(Boolean) : [];

function detailsOf(c: Column, o: LayoutOptions, table: TableModel): string[] {
  if (!o.detail) return [];
  const x: string[] = [];
  for (const ix of table.indexes ?? []) {
    if (ix.columnIds.includes(c.id)) x.push(`${ix.unique ? "unique" : "index"} ${indexName(table, ix)}`);
  }
  if (o.refs?.[c.id]) x.push(`→ ${o.refs[c.id]}`);
  if (c.defaultValue.trim()) x.push(`default ${c.defaultValue.trim()}`);
  if (c.check.trim()) x.push(`check ${c.check.trim()}`);
  return x;
}

/** Greedy packing of pills into lines no wider than `maxW` (an oversized pill gets its own line). */
function packPills(values: string[], maxW: number): string[][] {
  const lines: string[][] = [];
  let cur: string[] = [];
  let w = 0;
  for (const v of values) {
    const pw = pillWidth(v);
    if (cur.length && w + pw > maxW) { lines.push(cur); cur = []; w = 0; }
    cur.push(v);
    w += pw;
  }
  if (cur.length) lines.push(cur);
  return lines;
}

/**
 * `layoutTable` for a table of a design: foreign keys are taken from `data`, the (application-wide) settings
 * from `settings` (defaults when omitted), and `extra` overrides both.
 */
export function tableLayout(data: DesignData, table: TableModel, extra: Partial<LayoutOptions> = {}, settings: DesignSettings = DEFAULT_SETTINGS): TableLayout {
  const fkColumnIds = data.relationships.filter((r) => r.fromTableId === table.id).map((r) => r.fromColumnId);
  return layoutTable(table, { ...settings, fkColumnIds, grid: !extra.detail, ...extra });
}

/**
 * Computes the tabular layout of a table: column widths, wrapped text, row heights and the
 * line anchors. Widths are grid multiples; auto-width tables grow with their content,
 * fixed-width tables give the leftover space to the description column.
 */
export function layoutTable(table: TableModel, opts: LayoutOptions): TableLayout {
  const logical = !opts.expandAll && opts.viewMode === "logical";
  const asColumn = opts.descriptionStyle === "column";
  const grid = !!opts.grid && !asColumn;
  // Groups are hidden (columns laid out as if no group existed) with the "Hide groups" option, and always in the
  // logical view. The detail dialog (expandAll) always shows them.
  const flat = (!!opts.hideGroups || logical) && !opts.expandAll;
  const fkSet = new Set(opts.fkColumnIds ?? []);
  const reveal = new Set(opts.revealIds ?? []);
  // Logical view: a column shows when its own flag is on, or when it has a mandatory property (PK / FK / ...).
  const mandatory = new Set(opts.logicalMandatory ?? ["pk", "fk"]);
  const logicalVisible = (c: Column) =>
    c.logicalErd ||
    reveal.has(c.id) ||
    (mandatory.has("pk") && c.primaryKey) ||
    (mandatory.has("fk") && fkSet.has(c.id)) ||
    (mandatory.has("nn") && c.notNull) ||
    (mandatory.has("uq") && isUniqueColumn(table, c)) ||
    (mandatory.has("ai") && c.autoIncrement);

  // 1. What is visible: a tree of shown columns and groups (groups may contain groups).
  type VisCol = { kind: "column"; c: Column; depth: number };
  type VisGroup = { kind: "group"; g: ColumnGroup; children: Vis[]; count: number; collapsed: boolean; depth: number };
  type Vis = VisCol | VisGroup;
  const build = (items: TableItem[], depth: number): Vis[] => {
    const out: Vis[] = [];
    for (const item of items) {
      if (item.kind === "column") {
        if (!(logical && !logicalVisible(item))) out.push({ kind: "column", c: item, depth });
      } else if (flat && !reveal.has(item.id)) {
        out.push(...build(item.items, depth));
      } else {
        const children = build(item.items, depth + 1);
        const count = countCols(children);
        if (logical && count === 0 && !reveal.has(item.id)) continue;
        out.push({ kind: "group", g: item, children, count, depth, collapsed: opts.collapsedIds ? opts.collapsedIds.includes(item.id) : !opts.expandAll && item.collapsed });
      }
    }
    return out;
  };
  const countCols = (vs: Vis[]): number => vs.reduce((n, v) => n + (v.kind === "column" ? 1 : v.count), 0);
  const vis = build(table.items, 0);
  // Every node of the tree, and the columns actually drawn (not under a collapsed group).
  const walkAll = (vs: Vis[]): Vis[] => vs.flatMap((v) => (v.kind === "column" ? [v] : [v, ...walkAll(v.children)]));
  const walkShown = (vs: Vis[]): VisCol[] => vs.flatMap((v) => (v.kind === "column" ? [v] : v.collapsed ? [] : walkShown(v.children)));
  const allVis = walkAll(vis);
  const shownVis = walkShown(vis);
  const shown: Column[] = shownVis.map((v) => v.c);
  const indent = Math.max(0, opts.indent ?? 0);

  // 2. Column widths from content.
  const kinds = indexKinds(table);
  // Members of a composite primary key are labelled PK1, PK2, ... in column order.
  const pkCols = allColumns(table).filter((c) => c.primaryKey);
  const pkLabelOf = (c: Column) => (!c.primaryKey ? "" : pkCols.length > 1 ? `PK${pkCols.indexOf(c) + 1}` : "PK");
  const hasDesc = opts.showDescriptions && shown.some((c) => c.description.trim());
  const hasEnum = shown.some((c) => enumOf(c, opts).length > 0);
  const hasDetails = shown.some((c) => detailsOf(c, opts, table).length > 0);

  const keyContent = Math.max(
    0,
    ...shown.map((c) => {
      const tags = tagsOf(c, opts, kinds);
      const tagW = tags.reduce((s, t) => s + pillWidth(t), 0);
      // Grid (diagram): PK, FK and the tags side by side on one line; else stacked, one line each.
      if (grid) return (c.primaryKey ? textWidth(pkLabelOf(c), 9, { bold: true }) + 4 : 0) + (fkSet.has(c.id) ? textWidth("FK", 9, { bold: true }) + 4 : 0) + tagW;
      return Math.max(c.primaryKey || fkSet.has(c.id) ? textWidth(pkLabelOf(c) || "PK", 9, { bold: true }) : 0, tagW);
    }),
  );
  const keyW = Math.max(KEY_MIN, Math.ceil(keyContent) + 10);
  // Indented names (detail view): the name cell holds the indent of the column's depth.
  let nameW = Math.max(40, ...shownVis.map(({ c, depth }) => Math.ceil(textWidth(c.name, 12, { mono: true }) * (c.primaryKey ? 1.06 : 1)) + CELL_PAD + depth * indent));
  nameW = Math.max(nameW, (opts.minWidths?.name ?? 0) + Math.max(0, ...shownVis.map((v) => v.depth * indent)));
  let typeW = Math.max(30, opts.minWidths?.type ?? 0, ...shown.map((c) => Math.ceil(textWidth(c.dataType, 10, { mono: true })) + CELL_PAD));

  const longestDesc = hasDesc ? Math.max(...shown.flatMap((c) => c.description.split("\n").map((l) => textWidth(l, 10)))) : 0;
  const descWant = Math.max(DESC_MIN, Math.min(Math.ceil(longestDesc) + CELL_PAD, opts.maxDescWidth ?? 240));
  const enumTotal = hasEnum ? Math.max(...shown.map((c) => enumOf(c, opts).reduce((s, v) => s + pillWidth(v), 0))) : 0;

  let descW = 0;
  let enumW = 0;
  if (asColumn) {
    if (hasDesc) descW = descWant;
    if (hasEnum) enumW = Math.ceil(Math.min(enumTotal, 170)) + CELL_PAD;
  } else {
    // Inline: description + enum pills sit under the name + type cells, which must be wide enough.
    const want = Math.max(hasDesc ? descWant : 0, hasEnum ? Math.min(Math.ceil(enumTotal) + CELL_PAD, opts.maxDescWidth ?? 240) : 0);
    if (want && nameW + typeW < want) nameW += want - (nameW + typeW);
  }
  let detailsW = 0;
  if (hasDetails) {
    const m = Math.max(...shown.flatMap((c) => detailsOf(c, opts, table).map((e) => Math.min(textWidth(e, 10), 170))));
    detailsW = Math.ceil(m) + CELL_PAD;
  }

  const sum = keyW + nameW + typeW + descW + enumW + detailsW;
  const headerMin = textWidth(table.name, 14, { bold: true }) + 28;
  const groupMin = Math.max(0, ...allVis.flatMap((v) => (v.kind === "group" ? [textWidth(v.g.name, 12, { bold: true }) + 76 + v.depth * indent] : [])));
  const auto = table.autoWidth !== false;
  const width = auto
    ? Math.ceil(Math.max(MIN_WIDTH, headerMin, groupMin, sum) / GRID) * GRID
    : Math.max(MIN_WIDTH, snap(table.width));

  // 3. Distribute leftover / shrink.
  const leftover = width - sum;
  if (leftover >= 0) {
    if (descW) descW += leftover; else nameW += leftover;
  } else {
    const fixed = keyW + enumW + detailsW;
    const avail = width - fixed - (descW ? DESC_MIN : 0);
    const need = nameW + typeW;
    const k = Math.max(0.3, Math.min(1, avail / need));
    nameW = Math.floor(nameW * k);
    typeW = Math.floor(typeW * k);
    const rest = width - fixed - nameW - typeW;
    if (descW) descW = rest; else nameW += rest;
  }

  // 4. Rows.
  const rows: LayoutRow[] = [];
  const anchorY: Record<string, number> = {};
  const headerAnchor = snap(HEADER_H / 2);
  // Lines attach in the middle of a row's first line (grid: of its first square).
  const anchorFor = (top: number, h: number) => snap(top + Math.min(h, grid ? SQUARE : 30) / 2);
  // The header: one line, or (grid, a fixed-width table too narrow for its name) the name wrapped over more squares.
  const countW = textWidth(`(${allColumns(table).length})`, 10) + 6;
  const headerLines = grid ? wrapText(table.name, Math.max(40, width - 24 - countW), 14, { bold: true }) : [table.name];
  const headerHeight = grid ? squares(headerLines.length * HEADER_LINE_H + 12) : HEADER_H;
  let y = headerHeight;

  // The diagram shows the short description only; the table view (`detail`) shows the detailed one under it too.
  const shortDesc = (table.shortDescription ?? "").trim();
  const longDesc = opts.detail ? (table.description ?? "").trim() : "";
  if (opts.showDescriptions && (shortDesc || longDesc)) {
    const lines = shortDesc ? wrapText(shortDesc, width - 24, 11) : [];
    const longLines = longDesc ? wrapText(longDesc, width - 24, 11) : [];
    // A half-line gap between the two.
    const gap = lines.length && longLines.length ? LINE_H / 2 : 0;
    const n = lines.length + longLines.length;
    const height = grid ? squares(n * LINE_H + gap + 12) : rowHeight(n, 12 + gap);
    rows.push({ type: "tabledesc", id: "tabledesc", top: y, height, lines, longLines, ...(grid ? { padTop: centred(height, n) } : {}) });
    y += height;
  }

  const pushColumn = (c: Column, depth: number, groupId?: string) => {
    const tags = tagsOf(c, opts, kinds);
    const pk = c.primaryKey;
    const fk = fkSet.has(c.id);
    const keyLines = grid ? 1 : (pk ? 1 : 0) + (fk ? 1 : 0) + (tags.length ? 1 : 0);
    const textW = (asColumn ? descW : nameW + typeW) - CELL_PAD;
    const descLines = hasDesc && c.description.trim() ? wrapText(c.description, textW, 10) : [];
    const ev = enumOf(c, opts);
    const enumLines = ev.length ? packPills(ev, (asColumn ? enumW : nameW + typeW) - CELL_PAD) : [];
    const detailLines = detailsOf(c, opts, table).flatMap((e) => wrapText(e, detailsW - CELL_PAD, 10));
    const lines = asColumn
      ? Math.max(1, descLines.length, enumLines.length, keyLines, detailLines.length)
      : Math.max(1 + descLines.length + enumLines.length, keyLines, detailLines.length);
    // Grid: name + type and a one-line description fit one square; a longer description (or enum pills) takes more.
    const height = grid ? squares(lines * LINE_H + 12) : rowHeight(lines);
    rows.push({ type: "column", id: c.id, top: y, height, groupId, depth, pk, pkLabel: pkLabelOf(c), fk, tags, descLines, enumLines, detailLines, ...(grid ? { padTop: centred(height, lines) } : {}) });
    anchorY[c.id] = anchorFor(y, height);
    y += height;
  };

  const pushRows = (vs: Vis[], parentId?: string) => {
    for (const v of vs) {
      if (v.kind === "column") { pushColumn(v.c, v.depth, parentId); continue; }
      const descLines = opts.showDescriptions && v.g.description.trim() ? wrapText(v.g.description, width - 40 - v.depth * indent, 10) : [];
      // Grid: the bar sits 3px in from the row's top and bottom, so a title + one description line still fit one square.
      const height = grid ? squares((1 + descLines.length) * LINE_H + 10) : rowHeight(1 + descLines.length);
      const top = y;
      rows.push({ type: "group", id: v.g.id, top, height, collapsed: v.collapsed, hiddenCount: v.count, descLines, depth: v.depth, parentId, ...(grid ? { padTop: centred(height, 1 + descLines.length) } : {}) });
      y += height;
      // Columns of the group that are not drawn (collapsed, or hidden by the logical view) attach to its header;
      // the ones drawn below (at any depth) get their own anchor.
      for (const c of itemColumns(v.g.items)) anchorY[c.id] = anchorFor(top, height);
      if (!v.collapsed) pushRows(v.children, v.g.id);
    }
  };
  pushRows(vis);
  // Columns hidden by the logical view attach to the table header.
  for (const c of allColumns(table)) if (!(c.id in anchorY)) anchorY[c.id] = headerAnchor;

  if (!rows.some((r) => r.type !== "tabledesc")) {
    const h = grid ? SQUARE : 30;
    rows.push({ type: "empty", id: "empty", top: y, height: h });
    y += h;
  }
  return {
    width,
    height: grid ? squares(y) : Math.ceil(y / GRID) * GRID,
    headerHeight,
    headerLines,
    grid,
    rows,
    anchorY,
    cols: { key: keyW, name: nameW, type: typeW, desc: descW, enum: enumW, details: detailsW },
  };
}
