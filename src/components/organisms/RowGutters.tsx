"use client";
import { useEffect, useRef, useState } from "react";
import { HEADER_H, type LayoutRow, type TableLayout } from "@/domain/layout";
import { itemColumns, itemGroups } from "@/domain/model";
import { draggedIds, dropPlan, type DropPlan, type RowDrag } from "@/domain/rowDrag";
import type { TableItem } from "@/domain/types";

/**
 * Row dragging in the table view (no buttons): pressing on a part of a row without text and moving a few px drags the
 * column / group (columns and groups move anywhere, also into and out of groups, and groups into other groups), while
 * pressing on text (or within a few px of it) keeps the browser's text selection, so text can still be selected and
 * copied. A press that does not move stays a click (select / toggle a group); double-clicking a row edits it.
 * Rendered over the card (drop line, drop zone, the dragged label), in its coordinates, so it must sit in the same
 * positioned wrapper as the card; rows of the card carry `data-card-row`.
 *
 * Dragging uses pointer events rather than HTML drag and drop, so it also works on touch screens and the auto
 * scroll is ours: near the top / bottom edge of the scroll area (or beyond it) the view scrolls, faster the closer
 * the pointer gets to the edge, and keeps scrolling while the pointer rests there. The wheel works as well.
 */

/** `editingId` value while the table itself (its header) is edited. */
export const TABLE_EDIT_ID = "__table__";

type Rows = Extract<LayoutRow, { type: "column" | "group" }>;
type Drag = RowDrag & { label: string };

/** Moving this far (px) after pressing on a row turns the press into a drag. */
const DRAG_THRESHOLD = 4;

/**
 * Invisible margin (px) around text that still counts as text: pressing there starts a text selection, so copying
 * does not need a precise aim. Horizontal / vertical.
 */
const TEXT_MARGIN_X = 8;
const TEXT_MARGIN_Y = 5;

/** Is (x, y) (client coordinates) on, or within the margin of, text of the row element `row`? */
function nearText(row: Element, x: number, y: number): boolean {
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (x >= r.left - TEXT_MARGIN_X && x <= r.right + TEXT_MARGIN_X && y >= r.top - TEXT_MARGIN_Y && y <= r.bottom + TEXT_MARGIN_Y) return true;
    }
  }
  return false;
}
/** Auto scroll: height of the edge zones (px) and speed at / beyond the edge (px per second). */
const EDGE_ZONE = 80;
const MAX_SPEED = 1500;
const MIN_SPEED = 80;

const GRIP = (
  <svg width="10" height="14" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
    {[2, 8, 14].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.5" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.5" />])}
  </svg>
);

function nameOf(items: TableItem[], id: string): string {
  return [...itemColumns(items), ...itemGroups(items)].find((x) => x.id === id)?.name ?? "";
}

/** Top and bottom of what is dragged: a column row, or a group with all its rows (sub-groups included). */
function spanOf(items: TableItem[], rows: Rows[], d: RowDrag): { top: number; bottom: number } | null {
  const ids = draggedIds(items, d);
  const mine = rows.filter((r) => ids.has(r.id));
  if (!mine.length) return null;
  return { top: Math.min(...mine.map((r) => r.top)), bottom: Math.max(...mine.map((r) => r.top + r.height)) };
}

export function RowGutters({ items, layout, scrollEl, editingId, onDone, onMove, onDragChange, indent }: {
  /** The items the card shows (filtered while searching). */
  items: TableItem[];
  layout: TableLayout;
  /** Indent (px) per nesting level, as drawn by the card (the drop line starts at the target's level). */
  indent: number;
  /** The scroll area to auto-scroll while dragging. */
  scrollEl: HTMLElement | null;
  /** Row being edited (a column / group id, or TABLE_EDIT_ID). */
  editingId: string | null;
  onDone: () => void;
  onMove: (drag: RowDrag, plan: DropPlan) => void;
  /** A drag starts / ends (the view leaves room for the "end of table" drop zone below the card). */
  onDragChange?: (dragging: boolean) => void;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [plan, setPlan] = useState<DropPlan | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  // The pointer is below the last row (over the "end of the table" drop zone).
  const [belowEnd, setBelowEnd] = useState(false);
  const rows = layout.rows.filter((r): r is Rows => r.type === "column" || r.type === "group");
  // Latest values for the window listeners / animation frame of a drag in progress.
  const live = useRef({ items, layout, scrollEl, onMove, onDragChange, editingId });
  useEffect(() => { live.current = { items, layout, scrollEl, onMove, onDragChange, editingId }; });
  // Starts a drag (set below; the press-to-drag listener above is attached once and calls the latest one).
  const beginRef = useRef<(d: Drag, from: { x: number; y: number }, now: { x: number; y: number }) => void>(() => {});
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  // Press-to-drag on the card's rows, with a grab cursor where that applies.
  useEffect(() => {
    const wrap = layerRef.current?.parentElement;
    if (!wrap) return;
    /** The row a pointer event over the card can drag (not the edited row, not a control, not text), or null. */
    const draggable = (e: PointerEvent): Rows | null => {
      const t = e.target as HTMLElement | null;
      if (!t || layerRef.current?.contains(t) || t.closest("input, textarea, select, button, a, label, [contenteditable=true]")) return null;
      const box = layerRef.current!.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right) return null; // beside the card (gutters)
      const y = e.clientY - box.top;
      const r = live.current.layout.rows.find((x): x is Rows => (x.type === "column" || x.type === "group") && y >= x.top && y < x.top + x.height);
      if (!r || r.id === live.current.editingId) return null;
      const el = t.closest("[data-card-row]");
      if (el && nearText(el, e.clientX, e.clientY)) return null;
      return r;
    };
    const move = (e: PointerEvent) => {
      // A grab cursor where pressing drags the row (no text there).
      if (e.buttons === 0) wrap.style.cursor = !stopRef.current && draggable(e) ? "grab" : "";
    };
    const leave = () => { wrap.style.cursor = ""; };
    // Press on a row without text: a drag once the pointer moves; otherwise the press stays an ordinary click.
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || stopRef.current) return;
      const r = draggable(e);
      if (!r) return; // text (or a control): the browser selects text as usual
      e.preventDefault(); // no text selection from here; click / double-click still fire
      const from = { x: e.clientX, y: e.clientY };
      const pmove = (ev: PointerEvent) => {
        if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_THRESHOLD) return;
        cleanup();
        window.getSelection()?.removeAllRanges();
        // The click that ends the drag must not also select / toggle the row it lands on.
        const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
        window.addEventListener("click", swallow, { capture: true, once: true });
        // That click (if any) comes right after the pointer is released; drop the guard just after.
        const release = () => setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
        window.addEventListener("pointerup", release, { capture: true, once: true });
        window.addEventListener("pointercancel", release, { capture: true, once: true });
        beginRef.current({ type: r.type, id: r.id, label: nameOf(live.current.items, r.id) }, from, { x: ev.clientX, y: ev.clientY });
      };
      const cleanup = () => {
        window.removeEventListener("pointermove", pmove);
        window.removeEventListener("pointerup", cleanup);
        window.removeEventListener("pointercancel", cleanup);
      };
      window.addEventListener("pointermove", pmove);
      window.addEventListener("pointerup", cleanup);
      window.addEventListener("pointercancel", cleanup);
    };
    wrap.addEventListener("pointermove", move);
    wrap.addEventListener("pointerleave", leave);
    wrap.addEventListener("pointerdown", down);
    return () => {
      wrap.removeEventListener("pointermove", move);
      wrap.removeEventListener("pointerleave", leave);
      wrap.removeEventListener("pointerdown", down);
      wrap.style.cursor = "";
    };
  }, []);

  /** Drag `d`, pressed at `from`, with the pointer now at `now`. */
  const beginDrag = (d: Drag, _from: { x: number; y: number }, now: { x: number; y: number }) => {
    if (editingId) onDone();
    stopRef.current?.();
    let pointer = now;
    let current: DropPlan | null = null;
    let raf = 0;
    let last = performance.now();
    const recompute = () => {
      const layer = layerRef.current;
      if (!layer) return;
      const y = pointer.y - layer.getBoundingClientRect().top;
      current = dropPlan(live.current.items, live.current.layout, d, y);
      setPlan(current);
      const rs = live.current.layout.rows.filter((r) => r.type === "column" || r.type === "group");
      setBelowEnd(rs.length > 0 && y >= rs[rs.length - 1].top + rs[rs.length - 1].height);
    };
    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const el = live.current.scrollEl;
      if (el) {
        const r = el.getBoundingClientRect();
        const zone = Math.min(EDGE_ZONE, r.height / 4);
        const fromTop = pointer.y - r.top;
        const fromBottom = r.bottom - pointer.y;
        // 0 at the inner edge of the zone, 1 at (or beyond) the edge of the scroll area; eased so that small
        // moves into the zone scroll gently and the speed builds up towards the edge.
        const t = fromTop < zone ? Math.min(1, (zone - fromTop) / zone) : fromBottom < zone ? -Math.min(1, (zone - fromBottom) / zone) : 0;
        if (t) {
          const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * t * t;
          const before = el.scrollTop;
          el.scrollTop += (t > 0 ? -1 : 1) * speed * (dt / 1000);
          if (el.scrollTop !== before) recompute();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      pointer = { x: ev.clientX, y: ev.clientY };
      setGhost(pointer);
      recompute();
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key, true);
      live.current.scrollEl?.removeEventListener("scroll", recompute);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      stopRef.current = null;
      setDrag(null); setPlan(null); setGhost(null); setBelowEnd(false);
      live.current.onDragChange?.(false);
    };
    const up = () => {
      const p = current;
      stop();
      if (p) live.current.onMove(d, p);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopImmediatePropagation(); // cancels the drag only, not the table view
      stop();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key, true);
    live.current.scrollEl?.addEventListener("scroll", recompute);
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
    stopRef.current = stop;
    setDrag(d);
    setGhost(pointer);
    live.current.onDragChange?.(true);
    raf = requestAnimationFrame(tick);
    recompute();
  };
  useEffect(() => { beginRef.current = beginDrag; });

  const span = drag ? spanOf(items, rows, drag) : null;
  const lastBottom = rows.length ? rows[rows.length - 1].top + rows[rows.length - 1].height : HEADER_H;
  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0">
      {drag && span && <div className="absolute inset-x-0 bg-slate-50/70" style={{ top: span.top, height: span.bottom - span.top }} />}
      {plan?.intoId && (() => {
        const r = rows.find((x) => x.id === plan.intoId);
        return r && <div className="absolute inset-x-0 rounded-md bg-blue-500/15 ring-2 ring-inset ring-blue-600" style={{ top: r.top, height: r.height }} />;
      })()}
      {plan && !plan.intoId && (
        <div className="absolute right-0 z-20 h-[3px] -translate-y-1/2 rounded-full bg-blue-600" style={{ top: plan.y, left: plan.indent * indent }}>
          <span className="absolute -left-1 -top-[3px] h-[9px] w-[9px] rounded-full border-2 border-blue-600 bg-white" />
        </div>
      )}
      {drag && (
        <div
          className={`absolute inset-x-0 flex items-center justify-center rounded-md border-2 border-dashed text-xs ${belowEnd && plan ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 text-slate-400"}`}
          style={{ top: Math.max(layout.height, lastBottom) + 8, height: 40 }}
        >
          Drop here: end of the table, outside any group
        </div>
      )}
      {drag && ghost && (
        <div className="pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-md bg-slate-800 px-2 py-1 text-xs dark:bg-slate-300 text-white shadow-lg" style={{ left: ghost.x + 14, top: ghost.y + 10 }}>
          {GRIP}
          <span className="text-white/60">{drag.type === "group" ? "Group" : "Column"}</span>
          <span className="mono font-semibold">{drag.label || "(unnamed)"}</span>
          {plan?.intoId && <span className="text-blue-300">→ into {nameOf(items, plan.intoId)}</span>}
          {!plan && <span className="text-white/50">(no change)</span>}
        </div>
      )}
    </div>
  );
}
