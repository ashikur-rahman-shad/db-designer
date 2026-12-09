"use client";
import { Fragment, type HTMLAttributes, type ReactNode } from "react";
import { HEADER_H, HEADER_LINE_H, LINE_H, type LayoutRow, type TableLayout } from "@/domain/layout";
import { allColumns, allGroups } from "@/domain/model";
import type { TableModel } from "@/domain/types";
import { hasTextSelection } from "@/lib/selection";

export type CardTarget = { kind: "table" } | { kind: "column"; id: string } | { kind: "group"; id: string };

/** The cells of a column row ("details" = references / default / check of the detail view). */
export type CardField = "name" | "type" | "desc" | "enum" | "details";

/** The column grid of the card, so an inline editor can line its inputs up with the cells. */
export interface CardGrid {
  /** `grid-template-columns` of a column row. */
  template: string;
  /** 1-based grid column of a cell, or 0 when the card does not show it. */
  col: (field: "key" | CardField) => number;
  keyWidth: number;
}

export interface TableCardProps {
  table: TableModel;
  layout: TableLayout;
  headerProps?: HTMLAttributes<HTMLDivElement>;
  /** Pointer-down on a part of the table (header / description = table, a row = that column or group). */
  onSelect?: (target: CardTarget, e: React.PointerEvent) => void;
  /** Highlighted column or group id. */
  selectedId?: string | null;
  onToggleGroup?: (groupId: string, collapsed: boolean) => void;
  /** true (detail dialog): the whole group row toggles. false (canvas): only the ▶/▼ chevron toggles; the row selects. */
  toggleWholeRow?: boolean;
  /** Text to highlight (case-insensitive) in names, descriptions, enum values and defaults. */
  highlight?: string;
  /** Column count shown after the name; defaults to the columns of `table` (pass the full count when it is filtered). */
  totalColumns?: number;
  /** Double-click (or right-click) on the header, a column or a group row; `field` is the cell it happened in (column rows). */
  onEdit?: (target: CardTarget, field?: CardField) => void;
  /** Drawn instead of the header (the table is edited in place), `headerHeight` px high. */
  headerEditor?: ReactNode;
  /** Header height (default: the layout's). */
  headerHeight?: number;
  /** Row (column or group id) drawn by `renderEditor` instead of its normal content. */
  editingId?: string | null;
  renderEditor?: (row: LayoutRow, grid: CardGrid) => ReactNode;
  /**
   * Indent (px) per nesting level of a group's content: the same value as the layout's `indent` option (whose name
   * cells make room for it). 0 (canvas): nested groups are drawn one over the other at the left edge.
   */
  indent?: number;
  /**
   * Card look (table view): no table background, and every column is its own rounded box, set off from the next by a
   * small gap (no cell or row lines). Off (canvas): the usual table with lines.
   */
  cards?: boolean;
}

function mark(text: string, q: string): ReactNode {
  if (!q) return text;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let i = 0;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, i)) {
    if (at > i) parts.push(text.slice(i, at));
    parts.push(<mark key={at} className="rounded-sm bg-yellow-300 text-slate-900">{text.slice(at, at + q.length)}</mark>);
    i = at + q.length;
  }
  if (i === 0) return text;
  if (i < text.length) parts.push(text.slice(i));
  return parts.map((p, k) => <Fragment key={k}>{p}</Fragment>);
}

const TAG_TITLES: Record<string, string> = { UQ: "Unique (column flag or single-column unique index)", CK: "Part of a composite unique index (unique only together with the other columns)", IX: "Indexed", NN: "Not null", AI: "Identity / auto increment" };
const lineStyle = { lineHeight: `${LINE_H}px` } as const;
const preStyle = { ...lineStyle, whiteSpace: "pre" } as const;
const clip = "overflow-hidden text-ellipsis whitespace-nowrap";
const SELECTED = "bg-blue-500/10 ring-1 ring-inset ring-blue-500";

/** Folder mark in front of a group's name (in the table colour). */
const Folder = ({ color }: { color: string }) => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true" className="shrink-0" style={{ color }}>
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2h8.4A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
  </svg>
);

const Pill = ({ children, title, tone = "gray", q = "" }: { children: string; title?: string; tone?: "gray" | "enum"; q?: string }) => (
  <span
    title={title}
    className={`rounded px-1 text-[9px] font-semibold ${tone === "enum" ? "bg-indigo-100 text-indigo-700" : "bg-black/[0.08] text-slate-600"}`}
  >
    {mark(children, q)}
  </span>
);

/**
 * Presentational table: header + tabular rows.
 * Key cell (stacked): PK / FK / UQ NN AI. Then name, type, and either (canvas) the description and enum pills
 * under the name, or (detail dialog) separate description / enum / details columns.
 * Every row is positioned from the precomputed layout and long text is pre-wrapped into explicit lines,
 * so what is drawn always matches what the line router assumes.
 */
export function TableCard({ table, layout, headerProps, onSelect, selectedId, onToggleGroup, toggleWholeRow = false, highlight = "", totalColumns, onEdit, editingId, renderEditor, headerEditor, headerHeight: headerHeightProp, indent = 0, cards = false }: TableCardProps) {
  const headerHeight = headerHeightProp ?? layout.headerHeight ?? HEADER_H;
  const q = highlight.trim().toLowerCase();
  const cols = new Map(allColumns(table).map((c) => [c.id, c]));
  const groups = new Map(allGroups(table).map((g) => [g.id, g] as const));
  const w = layout.cols;
  const order = (["key", "name", "type", w.desc > 0 && "desc", w.enum > 0 && "enum", w.details > 0 && "details"] as const).filter(Boolean) as string[];
  const widths: Record<string, number> = { key: w.key, name: w.name, type: w.type, desc: w.desc, enum: w.enum, details: w.details };
  const template = order.map((n) => `${widths[n]}px`).join(" ");
  const col = (n: string) => order.indexOf(n) + 1;
  // Card look: rows are full-width boxes with a GAP px (below) gap at the top and bottom. INSET is the horizontal
  // margin of the group header bars on the canvas (0 in the card look, where everything is flush).
  const INSET = cards ? 0 : 4;
  const PAD_T = cards ? "pt-[5px]" : "pt-2"; // the text stays where it is in a full-height row
  const cell = `${cards ? "" : "border-l border-black/[0.06]"} px-1.5 ${PAD_T}`;
  const grid: CardGrid = { template, col: (n) => order.indexOf(n) + 1, keyWidth: w.key };
  /**
   * The grid of a row `depth` levels deep: it starts `depth * indent` px to the right (plus the card inset), taken from
   * its name cell, so the type and later cells line up in every row.
   */
  const templateAt = (depth: number) => order.map((n) => `${n === "name" ? widths[n] - depth * indent : widths[n]}px`).join(" ");
  const gridAt = (depth: number): CardGrid => (depth && indent ? { ...grid, template: templateAt(depth) } : grid);
  const EDITING = "z-10 ring-2 ring-inset ring-blue-500 shadow-lg";
  const fieldOf = (e: React.MouseEvent) => ((e.target as HTMLElement).closest("[data-field]") as HTMLElement | null)?.dataset.field as CardField | undefined;
  // Group look, like a file tree: a group's header is a soft, rounded bar in the table colour, set off by a small gap;
  // what is inside a group sits to the right of a thin guide line running down from the header to the group's last
  // row. No borders or coloured bands: the guide lines and the indent show the nesting.
  // Tints mix into the page "paper" colour (white, or the dark surface in the dark theme). How strong each one is
  // comes from the theme (`--tint-*`): the same percentage of a colour separates far less over a dark surface than
  // over white, so the dark theme uses stronger tints to keep the grouping readable.
  const mix = (strength: string) => `color-mix(in srgb, ${table.color} ${strength}, var(--paper))`;
  const headBg = mix("var(--tint-head)");
  const guideColor = mix("var(--tint-guide)");
  const GAP = 3; // space above and below a header bar (and, in the card look, a column box)
  const rowBg = mix("var(--tint-row)");
  const selectedBg = "color-mix(in srgb, #3b82f6 var(--tint-select), var(--paper))";
  const GUIDE_W = indent ? 2 : 3;
  /** x of the guide line of a group at `depth`: in the middle of the indent its content gets (canvas: the left edge). */
  const guideX = (depth: number) => (indent ? depth * indent + Math.round(indent / 2) - 1 : 0);
  /**
   * Row index -> depths of the groups whose last shown row it is (their guide line ends there). A group's rows are the
   * rows right after its header that are deeper than it.
   */
  const closing = new Map<number, number[]>();
  layout.rows.forEach((r, i) => {
    if (r.type !== "group") return;
    let last = i;
    while (last + 1 < layout.rows.length) {
      const n = layout.rows[last + 1];
      if ((n.type !== "column" && n.type !== "group") || n.depth <= r.depth) break;
      last++;
    }
    if (last > i) closing.set(last, [...(closing.get(last) ?? []), r.depth]);
  });
  /** The guide lines of the groups around a row (`depth` of them), each stopping short at its group's last row. */
  const guides = (depth: number, rowIndex: number) => {
    const ends = closing.get(rowIndex) ?? [];
    return Array.from({ length: depth }, (_, k) => (
      <span
        key={`guide${k}`} aria-hidden="true" className="pointer-events-none absolute top-0 rounded-full"
        style={{ left: guideX(k), width: GUIDE_W, bottom: ends.includes(k) ? 6 : 0, background: guideColor }}
      />
    ));
  };

  return (
    <div
      className="relative overflow-hidden"
      style={{ width: layout.width, height: layout.height, background: cards ? undefined : mix("var(--tint-card)") }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect?.({ kind: "table" }, e); }}
    >
      {headerEditor ? (
        <div className={`relative z-10 overflow-hidden px-3 py-2 ring-2 ring-inset ring-blue-500 ${cards ? "rounded-md" : ""}`} style={{ height: headerHeight, background: table.color }}>
          {headerEditor}
        </div>
      ) : (
      <div
        {...headerProps}
        onDoubleClick={onEdit ? () => onEdit({ kind: "table" }) : headerProps?.onDoubleClick}
        onContextMenu={onEdit ? (e) => { e.preventDefault(); onEdit({ kind: "table" }); } : undefined}
        title={onEdit ? "Double-click to edit the table" : headerProps?.title}
        className={`flex items-center px-3 text-sm font-semibold text-white ${cards ? "rounded-md" : ""} ${headerProps?.className ?? ""}`}
        style={{ height: headerHeight, background: table.color, ...headerProps?.style }}
      >
        {/* A long name in a narrow fixed-width table wraps (diagram): the header is then two or more squares high. */}
        <span className={layout.headerLines?.length > 1 ? "whitespace-pre" : clip} style={layout.headerLines?.length > 1 ? { lineHeight: `${HEADER_LINE_H}px` } : undefined}>
          {mark(layout.headerLines?.length > 1 ? layout.headerLines.join("\n") : table.name, q)}
        </span>
        <span className="ml-1.5 shrink-0 text-[10px] font-normal text-white/60" title="Number of columns">({totalColumns ?? allColumns(table).length})</span>
      </div>
      )}

      {layout.rows.map((row) => {
        const pos = { top: row.top, height: row.height };
        if (row.type === "tabledesc") {
          return (
            <div
              key={row.id}
              onPointerDown={(e) => onSelect?.({ kind: "table" }, e)}
              className={`absolute bg-black/[0.04] px-3 ${row.padTop === undefined ? "pt-1.5" : ""} text-[11px] text-slate-600 ${cards ? "rounded-md" : ""}`}
              style={{ ...pos, ...(cards ? { top: row.top + GAP, height: row.height - 2 * GAP } : {}), left: 0, right: 0, ...preStyle, ...(row.padTop !== undefined ? { paddingTop: row.padTop } : {}) }}
              title={row.longLines.length ? undefined : [table.shortDescription, table.description].filter((x) => x?.trim()).join("\n\n") || undefined}
            >
              {row.lines.length > 0 && <div className={row.longLines.length ? "font-medium text-slate-700" : "italic"}>{mark(row.lines.join("\n"), q)}</div>}
              {row.longLines.length > 0 && <div className="italic" style={row.lines.length ? { marginTop: LINE_H / 2 } : undefined}>{mark(row.longLines.join("\n"), q)}</div>}
            </div>
          );
        }
        if (row.type === "empty") {
          return (
            <div key={row.id} onPointerDown={(e) => onSelect?.({ kind: "table" }, e)} className="absolute inset-x-0 px-3 text-xs italic text-slate-400" style={{ ...pos, lineHeight: `${row.height}px` }}>
              No columns
            </div>
          );
        }
        if (row.type === "group") {
          const g = groups.get(row.id)!;
          const toggle = () => onToggleGroup?.(g.id, !row.collapsed);
          const n = row.hiddenCount;
          const lines = guides(row.depth, layout.rows.indexOf(row));
          const bar = { left: row.depth * indent + INSET, right: INSET, top: GAP, bottom: GAP, background: headBg };
          if (renderEditor && editingId === g.id) {
            return (
              <div key={row.id} className="absolute inset-x-0" style={pos}>
                {lines}
                <div className={`absolute overflow-hidden rounded-md px-2 pt-1 text-xs ${EDITING}`} style={bar}>
                  {renderEditor(row, gridAt(row.depth))}
                </div>
              </div>
            );
          }
          return (
            <div
              key={row.id}
              onPointerDown={(e) => onSelect?.({ kind: "group", id: g.id }, e)}
              // In the dialog the whole row toggles; a click that ends a text selection must not, so text can be copied.
              onClick={toggleWholeRow && onToggleGroup ? () => { if (!hasTextSelection()) toggle(); } : undefined}
              onDoubleClick={onEdit ? () => onEdit({ kind: "group", id: g.id }) : undefined}
              onContextMenu={onEdit ? (e) => { e.preventDefault(); onEdit({ kind: "group", id: g.id }); } : undefined}
              title={g.description || (onToggleGroup && toggleWholeRow ? `Click to collapse / expand${onEdit ? ", double-click to edit" : ""}` : undefined)}
              aria-expanded={!row.collapsed}
              data-card-row
              className={`group/row absolute inset-x-0 text-xs ${toggleWholeRow && onToggleGroup ? "cursor-pointer" : ""}`}
              style={pos}
            >
              {lines}
              <div
                className={`absolute overflow-hidden rounded-md px-2 ${row.padTop === undefined ? "pt-[5px]" : ""} ${toggleWholeRow && onToggleGroup ? "group-hover/row:brightness-[0.97]" : ""} ${selectedId === g.id ? "ring-1 ring-inset ring-blue-500" : ""}`}
                style={row.padTop !== undefined ? { ...bar, paddingTop: Math.max(0, row.padTop - GAP) } : bar}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-800" style={lineStyle}>
                  <span
                    data-no-deselect
                    onClick={!toggleWholeRow && onToggleGroup ? toggle : undefined}
                    title={!toggleWholeRow && onToggleGroup ? "Collapse / expand" : undefined}
                    className={`-my-1 -ml-1 flex w-5 items-center justify-center py-1 text-slate-500 ${!toggleWholeRow && onToggleGroup ? "cursor-pointer rounded hover:bg-black/10" : ""}`}
                  >
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                      className={`transition-transform ${row.collapsed ? "" : "rotate-90"}`}>
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </span>
                  <Folder color={`color-mix(in srgb, ${table.color} 85%, var(--ink))`} />
                  <span className={clip}>{mark(g.name, q)}</span>
                  <span
                    className={`ml-auto shrink-0 text-[10px] font-normal ${row.collapsed ? "text-slate-600" : "text-slate-500"}`}
                    title={row.collapsed ? `${n} ${n === 1 ? "column" : "columns"} hidden` : `${n} ${n === 1 ? "column" : "columns"} in this group (sub-groups included)`}
                  >
                    {toggleWholeRow ? (row.collapsed ? `${n} hidden` : `${n} ${n === 1 ? "column" : "columns"}`) : n}
                  </span>
                </div>
                {row.descLines.length > 0 && (
                  <div className="pl-[18px] text-[10px] text-slate-500" style={preStyle}>{mark(row.descLines.join("\n"), q)}</div>
                )}
              </div>
            </div>
          );
        }

        const c = cols.get(row.id)!;
        const inlineExtra = w.desc === 0 && (row.descLines.length > 0 || (w.enum === 0 && row.enumLines.length > 0));
        const span = inlineExtra ? "1 / span 2" : undefined; // key cell spans the extra (description / enum) line too
        const r1 = inlineExtra ? 1 : undefined;
        const inGroup = row.depth > 0;
        const lines = guides(row.depth, layout.rows.indexOf(row));
        const shift = row.depth * indent;
        // Grid layout (diagram): the text is centred in the row's squares, and the key cell is a single line.
        const padTop = row.padTop;
        const padStyle = padTop !== undefined ? { paddingTop: padTop } : undefined;
        const cellCls = padTop !== undefined ? cell.replace(PAD_T, "") : cell;
        if (renderEditor && editingId === c.id) {
          // The editor's box keeps the full row height (the row is grown to the editor's own height).
          return cards ? (
            <Fragment key={row.id}>
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0" style={pos}>{lines}</div>
              <div className={`absolute overflow-hidden rounded-md bg-white text-xs ${EDITING}`} style={{ ...pos, left: shift, right: 0 }}>
                {renderEditor(row, gridAt(row.depth))}
              </div>
            </Fragment>
          ) : (
            <div key={row.id} className={`absolute inset-x-0 overflow-hidden border-b border-black/[0.06] bg-white text-xs ${EDITING}`} style={{ ...pos, paddingLeft: shift }}>
              {lines}
              {renderEditor(row, gridAt(row.depth))}
            </div>
          );
        }
        const selected = selectedId === c.id;
        return (
          <Fragment key={row.id}>
          {/* Card look: the guide lines sit beside the (inset) box, in the row's full height. */}
          {cards && lines.length > 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0" style={pos}>{lines}</div>}
          <div
            onPointerDown={(e) => onSelect?.({ kind: "column", id: c.id }, e)}
            onDoubleClick={onEdit ? (e) => onEdit({ kind: "column", id: c.id }, fieldOf(e)) : undefined}
            onContextMenu={onEdit ? (e) => { e.preventDefault(); onEdit({ kind: "column", id: c.id }, fieldOf(e)); } : undefined}
            title={onEdit ? "Double-click (or right-click) to edit" : undefined}
            data-card-row
            className={cards
              ? `absolute grid overflow-hidden rounded-md text-xs ${selected ? "ring-1 ring-inset ring-blue-500" : ""}`
              : `absolute inset-x-0 grid text-xs ${shift ? "" : "border-b border-black/[0.06]"} ${inGroup ? "overflow-hidden" : ""} ${selected ? SELECTED : ""}`}
            style={cards ? {
              // A rounded box, inset (and indented inside groups), with a gap to its neighbours.
              top: row.top + GAP, height: row.height - 2 * GAP, left: shift, right: 0,
              gridTemplateColumns: gridAt(row.depth).template, gridTemplateRows: inlineExtra ? `${LINE_H + 5}px 1fr` : undefined,
              background: selected ? selectedBg : rowBg,
            } : {
              ...pos, gridTemplateColumns: gridAt(row.depth).template, gridTemplateRows: inlineExtra ? `${LINE_H + (padTop ?? 8)}px 1fr` : undefined,
              // Inside groups: the indent of the detail view (the guide lines sit in it).
              paddingLeft: shift,
            }}
          >
            {!cards && lines}
            {/* Indented rows: the separator starts at the indent, so it does not cross the guide lines. */}
            {!cards && shift > 0 && <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 h-px bg-black/[0.06]" style={{ left: shift }} />}
            {/* key cell: PK, then FK, then UQ / NN / AI — each on its own line, or (grid layout) side by side on one */}
            <div className={`${inGroup && !indent && !cards ? "pl-[6px] pr-1" : "px-1"} ${padTop !== undefined ? "" : PAD_T}`} style={{ gridColumn: 1, gridRow: span, ...padStyle }}>
              <div className={layout.grid ? "flex items-center gap-[3px] whitespace-nowrap" : ""} style={layout.grid ? lineStyle : undefined}>
                {row.pk && <div className="text-[9px] font-bold text-amber-600" style={lineStyle} title={row.pkLabel === "PK" ? "Primary key" : "Part of the composite primary key"}>{row.pkLabel}</div>}
                {row.fk && <div className="text-[9px] font-bold text-sky-600" style={lineStyle}>FK</div>}
                {row.tags.length > 0 && (
                  <div className="flex gap-[3px]" style={lineStyle}>
                    {row.tags.map((t) => <Pill key={t} title={TAG_TITLES[t]}>{t}</Pill>)}
                  </div>
                )}
              </div>
            </div>
            <div className={`${cellCls} mono ${clip} ${c.primaryKey ? "font-semibold" : ""}`} style={{ ...lineStyle, gridColumn: col("name"), gridRow: r1, ...padStyle }} title={c.name} data-field="name">{mark(c.name, q)}</div>
            <div className={`${cellCls} mono ${clip} text-[10px] text-slate-500`} style={{ ...lineStyle, gridColumn: col("type"), gridRow: r1, ...padStyle }} title={c.dataType} data-field="type">{c.dataType}</div>

            {inlineExtra && (
              <div className={`${cards ? "" : "border-l border-black/[0.06]"} px-1.5`} style={{ gridColumn: `${col("name")} / span 2`, gridRow: 2 }}>
                {row.descLines.length > 0 && <div className="text-[10px] text-slate-400" style={preStyle}>{mark(row.descLines.join("\n"), q)}</div>}
                {w.enum === 0 && row.enumLines.map((line, i) => (
                  <div key={i} className="flex gap-[3px]" style={lineStyle}>{line.map((v) => <Pill key={v} tone="enum" q={q}>{v}</Pill>)}</div>
                ))}
              </div>
            )}

            {w.desc > 0 && (
              <div className={`${cell} text-[10px] italic text-slate-500`} style={{ ...preStyle, gridColumn: col("desc") }} data-field="desc">{mark(row.descLines.join("\n"), q)}</div>
            )}
            {w.enum > 0 && (
              <div className={cell} style={{ gridColumn: col("enum") }} data-field="enum">
                {row.enumLines.map((line, i) => (
                  <div key={i} className="flex gap-[3px]" style={lineStyle}>{line.map((v) => <Pill key={v} tone="enum" q={q}>{v}</Pill>)}</div>
                ))}
              </div>
            )}
            {w.details > 0 && (
              <div className={`${cell} text-[10px] text-slate-600`} style={{ ...preStyle, gridColumn: col("details") }} data-field="details">{mark(row.detailLines.join("\n"), q)}</div>
            )}
          </div>
          </Fragment>
        );
      })}
    </div>
  );
}
