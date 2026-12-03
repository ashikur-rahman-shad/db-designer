"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { tableLayout } from "@/domain/layout";
import { PLACE_GRID } from "@/domain/factory";
import { regionBbox } from "@/domain/region";
import { tableBoxes } from "@/domain/routing";
import { normalizeQuery } from "@/domain/search";
import { selectedTableIds, useEditor, useReadOnly } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { CanvasContextMenu } from "./CanvasContextMenu";
import { RegionLayer } from "./RegionLayer";
import { RelationshipLayer } from "./RelationshipLayer";
import { TableNode } from "./TableNode";

const MIN_ZOOM = 0.2, MAX_ZOOM = 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function Canvas() {
  const ref = useRef<HTMLDivElement>(null);
  const tables = useEditor((s) => s.data.tables);
  const showGrid = useEditor((s) => s.settings.showGrid);
  const view = useEditor((s) => s.view);
  const viewing = useEditor((s) => s.viewing);
  // Spotlight: while a table (or a column / group in one) is selected, everything else on the canvas is dimmed —
  // unless the user turned that off. How dark it gets is a setting too (never more than half: see MAX_DIM_STRENGTH).
  const selectionDims = useEditor((s) => s.selection?.type === "table" || s.selection?.type === "tables" || s.selection?.type === "column" || s.selection?.type === "group");
  const dimOnSelect = useEditor((s) => s.settings.dimOnSelect);
  const dimStrength = useEditor((s) => s.settings.dimStrength);
  const spotlight = selectionDims && dimOnSelect && dimStrength > 0;
  const readOnly = useReadOnly();
  // Which layer the pointer works on. On the region layer the tables and lines are drawn but deaf: only regions answer.
  const regionMode = useEditor((s) => s.activeLayer === "regions");
  const regionCount = useEditor((s) => s.data.regions.length);
  const { setView, select, selectTables, addTable, openCanvasMenu, closeCanvasMenu } = useEditor.getState();
  // Selection rectangle (screen coordinates inside the canvas) and Space-to-pan.
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const spaceRef = useRef(false);
  useEffect(() => {
    const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]");
    const set = (v: boolean) => { spaceRef.current = v; setSpaceDown(v); };
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e.target) && !document.querySelector("[role=dialog]")) { set(true); if (e.target === document.body) e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") set(false); };
    const blur = () => set(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  const toWorld = useCallback((cx: number, cy: number) => {
    const r = ref.current!.getBoundingClientRect();
    const v = useEditor.getState().view;
    return { x: (cx - r.left - v.x) / v.zoom, y: (cy - r.top - v.y) / v.zoom };
  }, []);

  // Wheel: ctrl/meta (or pinch) zooms around the cursor, plain wheel pans.
  useEffect(() => {
    const el = ref.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = useEditor.getState().view;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const cx = e.clientX - r.left, cy = e.clientY - r.top;
        const zoom = clamp(v.zoom * Math.exp(-e.deltaY * 0.01), MIN_ZOOM, MAX_ZOOM);
        const k = zoom / v.zoom;
        setView({ zoom, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
      } else {
        setView({ x: v.x - e.deltaX, y: v.y - e.deltaY });
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setView]);

  /**
   * Right-click on empty canvas: the menu to put a table there. A press on a table, a region or a line is handled by
   * that thing (and stops propagating), so whatever reaches the canvas itself is the background. The native menu is
   * refused everywhere on the canvas.
   */
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (e.target !== e.currentTarget || regionMode) return;
    const p = toWorld(e.clientX, e.clientY);
    select(null);
    openCanvasMenu({ at: { x: e.clientX, y: e.clientY }, target: { type: "canvas", x: p.x, y: p.y } });
  };

  const onBgDown = (e: React.PointerEvent) => {
    const el = ref.current!;
    closeCanvasMenu();
    // Pan: Space + drag, or the middle mouse button.
    if (e.button === 1 || spaceRef.current) {
      e.preventDefault();
      const start = { px: e.clientX, py: e.clientY, ...useEditor.getState().view };
      const move = (ev: PointerEvent) => setView({ x: start.x + ev.clientX - start.px, y: start.y + ev.clientY - start.py });
      const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    if (e.button !== 0) return;

    // On the region layer there is nothing to rectangle-select: a press on empty canvas just drops the selection.
    if (regionMode) {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) select(null);
      return;
    }

    // Drag on empty canvas: selection rectangle (Ctrl / Cmd / Shift adds to the current selection).
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const base = additive ? selectedTableIds(useEditor.getState().selection) : [];
    const r = el.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    let moved = false;
    // No text highlighting while rectangle-selecting (restored on release, so copying text elsewhere still works).
    window.getSelection()?.removeAllRanges();
    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    const move = (ev: PointerEvent) => {
      const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
      if (!moved && Math.abs(cx - sx) + Math.abs(cy - sy) < 4) return;
      moved = true;
      setMarquee({ x1: sx, y1: sy, x2: cx, y2: cy });
      const { view: v, data, settings } = useEditor.getState();
      const x1 = (Math.min(sx, cx) - v.x) / v.zoom, x2 = (Math.max(sx, cx) - v.x) / v.zoom;
      const y1 = (Math.min(sy, cy) - v.y) / v.zoom, y2 = (Math.max(sy, cy) - v.y) / v.zoom;
      const hit = [...tableBoxes(data, normalizeQuery(useEditor.getState().search), settings)].filter(([, b]) => b.x < x2 && b.x + b.w > x1 && b.y < y2 && b.y + b.h > y1).map(([id]) => id);
      selectTables([...base, ...hit]); // live: tables light up while dragging
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.userSelect = prevSelect;
      setMarquee(null);
      if (!moved && !additive) select(null); // a plain click on empty canvas clears the selection
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const zoomBy = (f: number) => {
    const el = ref.current!;
    const v = useEditor.getState().view;
    const cx = el.clientWidth / 2, cy = el.clientHeight / 2;
    const zoom = clamp(v.zoom * f, MIN_ZOOM, MAX_ZOOM);
    const k = zoom / v.zoom;
    setView({ zoom, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
  };

  const fit = () => {
    const el = ref.current!;
    const { data, settings } = useEditor.getState();
    if (!data.tables.length && !data.regions.length) return setView({ x: 40, y: 40, zoom: 1 });
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const t of data.tables) {
      const l = tableLayout(data, t, {}, settings);
      x1 = Math.min(x1, t.x); y1 = Math.min(y1, t.y);
      x2 = Math.max(x2, t.x + l.width); y2 = Math.max(y2, t.y + l.height);
    }
    // Regions are part of the drawing, so "Fit" shows them too.
    for (const r of data.regions) {
      const b = regionBbox(r.points);
      x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y);
      x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h);
    }
    const pad = 60;
    const zoom = clamp(Math.min((el.clientWidth - pad * 2) / (x2 - x1), (el.clientHeight - pad * 2) / (y2 - y1)), MIN_ZOOM, 1);
    setView({ zoom, x: (el.clientWidth - (x2 - x1) * zoom) / 2 - x1 * zoom, y: (el.clientHeight - (y2 - y1) * zoom) / 2 - y1 * zoom });
  };

  const add = () => {
    const el = ref.current!;
    const p = toWorld(el.getBoundingClientRect().left + el.clientWidth / 2 - 120, el.getBoundingClientRect().top + el.clientHeight / 2 - 60);
    addTable(p.x, p.y);
  };

  const minor = PLACE_GRID * view.zoom, major = PLACE_GRID * 5 * view.zoom;
  const gridStyle = showGrid
    ? {
        backgroundImage: [
          minor >= 6 ? "linear-gradient(to right, var(--grid-minor) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-minor) 1px, transparent 1px)" : "",
          "linear-gradient(to right, var(--grid-major) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-major) 1px, transparent 1px)",
        ].filter(Boolean).join(","),
        backgroundSize: [minor >= 6 ? `${minor}px ${minor}px, ${minor}px ${minor}px` : "", `${major}px ${major}px, ${major}px ${major}px`].filter(Boolean).join(","),
        backgroundPosition: `${view.x}px ${view.y}px`,
      }
    : {};

  return (
    <div ref={ref} data-canvas="" onPointerDown={onBgDown} onContextMenu={onContextMenu} className={`relative flex-1 touch-none overflow-hidden bg-slate-50 ${spaceDown ? "cursor-grab" : ""}`} style={gridStyle}>
      <div className="absolute left-0 top-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, transformOrigin: "0 0" }}>
        {/* Layer 2, between the blank background and the tables: the background regions. */}
        {!regionMode && <RegionLayer toWorld={toWorld} />}
        {/* Layer 3, the tables and their relationship lines. While the region layer is the active one the whole group
            stops answering the pointer, so drawing a region over a table never grabs the table. */}
        <div className="absolute left-0 top-0" style={regionMode ? { pointerEvents: "none" } : undefined}>
          <RelationshipLayer toWorld={toWorld} />
          {/* Dimming layer between the other tables (no z-index) and the selected ones (z-index 10). It ignores the pointer,
              so clicks still reach the canvas and the dimmed tables. Huge in world units so it covers any pan / zoom. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute transition-[background-color] duration-200"
            style={{ left: -100000, top: -100000, width: 200000, height: 200000, zIndex: 9, backgroundColor: spotlight ? `rgba(var(--dim-rgb), ${dimStrength})` : "transparent" }}
          />
          {tables.map((t) => <TableNode key={t.id} table={t} />)}
          {/* The selected line's label and adjusting dot are drawn above everything, tables included, so they can always be grabbed. */}
          <RelationshipLayer toWorld={toWorld} layer="over" />
        </div>
        {/* The region layer, while it is the active one: above the tables and the only layer the pointer reaches. */}
        {regionMode && <RegionLayer toWorld={toWorld} active spaceDown={spaceDown} />}
      </div>

      {marquee && (
        <div
          className="pointer-events-none absolute border border-blue-500 bg-blue-500/10"
          style={{ left: Math.min(marquee.x1, marquee.x2), top: Math.min(marquee.y1, marquee.y2), width: Math.abs(marquee.x2 - marquee.x1), height: Math.abs(marquee.y2 - marquee.y1) }}
        />
      )}

      {tables.length === 0 && !regionMode && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
          Empty design — click “Add table” or import SQL / JSON from the File menu.
        </div>
      )}

      {regionMode && regionCount === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
          No regions yet — drag on the canvas to drop the first corner, then click your way around the area.
        </div>
      )}

      <CanvasContextMenu />

      <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow" onPointerDown={(e) => e.stopPropagation()}>
        <Button variant="primary" size="sm" onClick={add} disabled={readOnly || regionMode} title={viewing ? "Read-only: viewing an old version" : readOnly ? "Read-only: switch to Edit mode to add tables" : regionMode ? "Switch to the Tables layer to add a table" : undefined}>+ Add table</Button>
        <Button variant="ghost" size="sm" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out">−</Button>
        <span className="w-10 text-center text-xs text-slate-500">{Math.round(view.zoom * 100)}%</span>
        <Button variant="ghost" size="sm" onClick={() => zoomBy(1.2)} aria-label="Zoom in">+</Button>
        <Button variant="ghost" size="sm" onClick={fit}>Fit</Button>
        <span
          className="hidden px-1 text-[11px] text-slate-400 lg:inline"
          title={regionMode
            ? "Drag on empty canvas to start a region · click to drop each corner · Enter or double-click closes it · Esc cancels · Backspace takes a corner back · Space+drag pans"
            : "Drag on empty canvas to select tables · Ctrl/⌘+click to add · Ctrl/⌘+A selects all"}
        >
          {regionMode ? "Regions · Drag: new region · Enter: close · Esc: cancel" : "Drag: select · Space+drag: pan"}
        </span>
      </div>
    </div>
  );
}
