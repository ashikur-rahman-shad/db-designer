"use client";
import { useEffect, useRef, useState } from "react";
import { snapPos } from "@/domain/grid";
import {
  MIN_REGION_POINTS, REGION_DESC_LINE, REGION_DESC_SIZE, REGION_LABEL_SIZE, canvasPaintMode, cleanPoints, distance,
  edgeMidpoints, openPath, regionLabelLayout, regionLabelPlacementAt, regionPaint, regionPath, rgba, translateEdge,
} from "@/domain/region";
import type { Point, Region } from "@/domain/types";
import { useEditor, useReadOnly } from "@/store/editorStore";

/** Pointer distance (screen px) within which a press lands on the first corner and closes the shape. */
const CLOSE_PX = 12;
/** How far the pointer has to travel (screen px) before a press on empty canvas becomes "start a polygon". */
const DRAG_PX = 4;

/**
 * The background-region layer: the irregular polygons drawn between the blank canvas and the tables.
 *
 * It is mounted twice by the canvas, never at the same time:
 *  - `active={false}` — below the tables and the relationship lines, drawn only, deaf to the pointer, so regions are
 *    a backdrop the diagram sits on;
 *  - `active` — above everything (the region layer is the selected one), the only layer that answers the pointer:
 *    regions can be drawn, picked, moved and reshaped while the tables underneath stay put.
 *
 * There is no tool to pick on the active layer: what the pointer does follows from the gesture. Pressing and dragging
 * on empty canvas drops the first corner and starts outlining; while an outline is being drawn, each press adds a
 * corner, Enter (or a double-click, or clicking the first corner again) closes it and Esc throws it away. With no
 * outline in progress, pressing a region picks it and dragging moves or reshapes it.
 */
export function RegionLayer({
  toWorld, active = false, spaceDown = false,
}: {
  toWorld: (cx: number, cy: number) => Point;
  active?: boolean;
  /** Space is held for panning: the layer lets every press through to the canvas. */
  spaceDown?: boolean;
}) {
  const regions = useEditor((s) => s.data.regions);
  const selection = useEditor((s) => s.selection);
  const zoom = useEditor((s) => s.view.zoom);
  const labelGap = useEditor((s) => s.settings.regionLabelGap);
  const showGrid = useEditor((s) => s.settings.showGrid);
  // Read-only (View / Simulate / an old version): regions can be selected, not drawn, moved or reshaped.
  const readOnly = useReadOnly();
  const { select, addRegion, updateRegion, setRegionPoints, deleteRegionPoint, deleteRegion, openCanvasMenu } = useEditor.getState();

  /** The shape being outlined: the corners placed so far, plus where the pointer is now (the rubber-band corner). */
  const [draft, setDraft] = useState<Point[]>([]);
  const [cursor, setCursor] = useState<Point | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  /** An outline in progress IS the draw mode: there is no tool to switch. */
  const drawing = draft.length > 0;
  /** Whether a polygon can be started / continued at all (the active layer, editable, not panning). */
  const canDraw = active && !readOnly && !spaceDown;
  /** Regions answer the pointer on the active layer, as long as no outline is being drawn and Space is not held. */
  const pickable = active && !spaceDown && !drawing;
  /** ... and they can be moved or reshaped only when the design may be changed at all. */
  const editable = pickable && !readOnly;
  const selectedId = selection?.type === "region" ? selection.id : null;

  /** World distance that matches `px` screen pixels, so handles and hit zones keep their size at any zoom. */
  const px = (n: number) => n / zoom;

  const clearDraft = () => { setDraft([]); setCursor(null); };

  /**
   * Close the outline and keep it as a region (the first and last corner are joined automatically). An outline that
   * never became a shape is simply dropped.
   */
  const finishDraft = () => {
    const pts = cleanPoints(draftRef.current);
    clearDraft();
    if (pts.length < MIN_REGION_POINTS) return;
    addRegion(pts);
  };

  // Leaving the region layer (or losing the right to edit) throws away a half-drawn shape.
  useEffect(() => { if (!canDraw) clearDraft(); }, [canDraw]);

  // Keyboard while the region layer is active: finish / cancel an outline, undo its last corner, delete a region.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable=true]") || document.querySelector("[role=dialog]")) return;
      if (draftRef.current.length > 0) {
        if (e.key === "Enter") { e.preventDefault(); finishDraft(); return; }
        if (e.key === "Escape") { e.preventDefault(); clearDraft(); return; }
        if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); setDraft((d) => d.slice(0, -1)); return; }
        return;
      }
      // Only Delete removes a region: Backspace is too easy to hit by accident (and is the browser's "back").
      const sel = useEditor.getState().selection;
      if (e.key === "Delete" && sel?.type === "region" && !readOnly) {
        e.preventDefault();
        deleteRegion(sel.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, readOnly]);

  /** Drag that keeps calling `onMove` with the pointer in world coordinates until the button is released. */
  const startDrag = (onMove: (world: Point) => void) => {
    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    const move = (ev: PointerEvent) => onMove(toWorld(ev.clientX, ev.clientY));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.userSelect = prevSelect;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Press on a region: selects it, and dragging moves the whole shape (snapped to the grid). */
  const startRegionDrag = (e: React.PointerEvent, region: Region) => {
    if (e.button !== 0) return; // middle button etc. falls through to the canvas (panning)
    e.stopPropagation();
    select({ type: "region", id: region.id });
    if (!editable) return;
    const start = toWorld(e.clientX, e.clientY);
    const from = region.points.map((p) => ({ ...p }));
    startDrag((world) => {
      const dx = snapPos(world.x - start.x), dy = snapPos(world.y - start.y);
      if (dx === 0 && dy === 0) return;
      setRegionPoints(region.id, from.map((p) => ({ x: p.x + dx, y: p.y + dy })));
    });
  };

  /** Drag one corner of a region. */
  const startCornerDrag = (e: React.PointerEvent, region: Region, index: number) => {
    if (e.button !== 0 || !editable) return;
    e.stopPropagation();
    select({ type: "region", id: region.id });
    startDrag((world) => {
      const pts = (useEditor.getState().data.regions.find((r) => r.id === region.id)?.points ?? []).map((p) => ({ ...p }));
      if (index >= pts.length) return;
      pts[index] = { x: snapPos(world.x), y: snapPos(world.y) };
      setRegionPoints(region.id, pts);
    });
  };

  /** Press on the middle of an edge: drags the whole edge — both its corners move together, in x and y (snapped). */
  const startEdgeDrag = (e: React.PointerEvent, region: Region, edge: number) => {
    if (e.button !== 0 || !editable) return;
    e.stopPropagation();
    select({ type: "region", id: region.id });
    const start = toWorld(e.clientX, e.clientY);
    const from = region.points.map((p) => ({ ...p }));
    startDrag((world) => {
      const dx = snapPos(world.x - start.x), dy = snapPos(world.y - start.y);
      const cur = useEditor.getState().data.regions.find((r) => r.id === region.id)?.points;
      const next = translateEdge(from, edge, dx, dy);
      if (cur && next.every((p, i) => cur[i] && cur[i].x === p.x && cur[i].y === p.y)) return;
      setRegionPoints(region.id, next);
    });
  };

  /** Right-click on a region (or, with one selected, anywhere on the layer but its corners): its menu, offering a new corner there. */
  const openRegionMenu = (e: React.MouseEvent, region: Region, at: Point = toWorld(e.clientX, e.clientY)) => {
    e.preventDefault();
    e.stopPropagation();
    select({ type: "region", id: region.id });
    openCanvasMenu({ at: { x: e.clientX, y: e.clientY }, target: { type: "region", id: region.id, at } });
  };

  /**
   * Press on the drawing surface (empty canvas, or anywhere while an outline is in progress):
   *  - an outline is in progress → place a corner, or close the shape when the press lands on the first corner again;
   *  - otherwise → a press that *moves* starts an outline, dropping its first corner on the nearest grid crossing;
   *    a press that does not move stays an ordinary click, which the canvas turns into "nothing selected".
   */
  const onSheetDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return; // middle button etc. falls through to the canvas (panning)
    const world = toWorld(e.clientX, e.clientY);
    const corner = { x: snapPos(world.x), y: snapPos(world.y) };
    const pts = draftRef.current;
    if (pts.length > 0) {
      e.stopPropagation();
      if (pts.length >= MIN_REGION_POINTS && distance(world, pts[0]) <= px(CLOSE_PX)) { finishDraft(); return; }
      setDraft([...pts, corner]);
      setCursor(world);
      return;
    }
    const sx = e.clientX, sy = e.clientY;
    let started = false;
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < DRAG_PX) return;
        started = true;
        setDraft([corner]);
      }
      setCursor(toWorld(ev.clientX, ev.clientY));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /**
   * Press on a label and drag: inside the region it follows the pointer freely, and once the pointer leaves the region
   * it slides along the outline, held clear of the edge. Window listeners, as for a region drag.
   */
  const startLabelDrag = (e: React.PointerEvent, region: Region) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select({ type: "region", id: region.id });
    if (!editable) return;
    startDrag((world) => {
      const placement = regionLabelPlacementAt(useEditor.getState().data.regions.find((r) => r.id === region.id)?.points ?? [], world);
      if (placement) updateRegion(region.id, { labelPos: placement });
    });
  };

  const label = (r: Region) => {
    const block = regionLabelLayout(r, { gap: labelGap });
    if (!block) return null;
    const { at: c, desc, boxed, labelH, width, height } = block;
    const top = c.y - height / 2 + (height - labelH - desc.length * REGION_DESC_LINE) / 2;
    return (
      <g
        style={{ userSelect: "none", cursor: editable ? "grab" : pickable ? "pointer" : "default" }}
        onPointerDown={pickable ? (e) => startLabelDrag(e, r) : undefined}
      >
        {/* Showing its description, the label sits in a box, so the sentence has something to stand on. The box is
            also the grab area; a bare label's grab area is the same rectangle, just not drawn. */}
        <rect
          x={c.x - width / 2} y={c.y - height / 2} width={width} height={height} rx={8}
          fill={boxed ? `color-mix(in srgb, ${r.color} 10%, var(--paper))` : "transparent"}
          stroke={boxed ? rgba(r.color, 0.55) : "none"} strokeWidth={boxed ? 1.5 : 0}
          style={{ pointerEvents: pickable ? "all" : "none" }}
        >
          {pickable && <title>{editable ? "Drag it anywhere in the region, or out of it to sit along the outline" : r.label}</title>}
        </rect>
        {r.label && (
          <text
            x={c.x} y={top + labelH / 2} textAnchor="middle" dominantBaseline="central"
            fontSize={REGION_LABEL_SIZE} fontWeight={700}
            style={{ fill: `color-mix(in srgb, ${r.color} 85%, var(--text))`, letterSpacing: 0.3, pointerEvents: "none" }}
          >{r.label}</text>
        )}
        {desc.map((line, i) => (
          <text
            key={i} x={c.x} y={top + labelH + REGION_DESC_LINE / 2 + i * REGION_DESC_LINE} textAnchor="middle" dominantBaseline="central"
            fontSize={REGION_DESC_SIZE} style={{ fill: "var(--muted)", pointerEvents: "none" }}
          >{line}</text>
        ))}
      </g>
    );
  };

  const shape = (r: Region) => {
    // See-through while this layer is being worked on (it covers the tables then) or while the grid is shown (so the
    // grid carries on through the regions); otherwise the finished, solid look the SVG export also draws.
    const paint = regionPaint(r, { mode: canvasPaintMode({ layerActive: active, showGrid }) });
    const selected = r.id === selectedId;
    const d = regionPath(r.points);
    return (
      <g key={r.id}>
        <path
          d={d}
          fill={paint.fill}
          stroke={paint.stroke}
          strokeWidth={r.strokeWidth}
          strokeLinejoin="round"
          style={{ pointerEvents: pickable ? "all" : "none", cursor: editable ? (selected ? "move" : "pointer") : pickable ? "pointer" : "default" }}
          onPointerDown={pickable ? (e) => startRegionDrag(e, r) : undefined}
          // Right-click picks the region and opens its menu (a right-press never drags it).
          onContextMenu={pickable ? (e) => openRegionMenu(e, r) : undefined}
        >
          {(r.label || r.description) && <title>{[r.label, r.description].filter(Boolean).join(" — ")}</title>}
        </path>
        {/* Selected: a crisp dashed outline on top of the translucent border, so the shape is unmistakable. */}
        {selected && active && (
          <path d={d} fill="none" stroke="#2563eb" strokeWidth={px(1.5)} strokeDasharray={`${px(6)} ${px(4)}`} strokeLinejoin="round" style={{ pointerEvents: "none" }} />
        )}
        {label(r)}
      </g>
    );
  };

  /** Corner and edge handles of the selected region. */
  const handles = (r: Region) => {
    const rad = px(5);
    return (
      <g key={`handles-${r.id}`}>
        {edgeMidpoints(r.points).map((m, i) => (
          <rect
            key={`e${i}`}
            x={m.x - px(3)} y={m.y - px(3)} width={px(6)} height={px(6)} rx={px(1.5)}
            fill="var(--paper)" stroke="#2563eb" strokeWidth={px(1.25)}
            style={{ pointerEvents: "all", cursor: "move" }}
            onPointerDown={(e) => startEdgeDrag(e, r, i)}
            onContextMenu={(e) => openRegionMenu(e, r, m)}
          ><title>Drag to move this edge (both its corners) · right-click to add a corner here</title></rect>
        ))}
        {r.points.map((p, i) => (
          <circle
            key={`c${i}`}
            cx={p.x} cy={p.y} r={rad}
            fill="#2563eb" stroke="var(--paper)" strokeWidth={px(1.5)}
            style={{ pointerEvents: "all", cursor: "grab" }}
            onPointerDown={(e) => startCornerDrag(e, r, i)}
            onDoubleClick={(e) => { e.stopPropagation(); if (r.points.length > MIN_REGION_POINTS) deleteRegionPoint(r.id, i); }}
            // Right-click: the corner's own menu (delete it), not the region's.
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openCanvasMenu({ at: { x: e.clientX, y: e.clientY }, target: { type: "regionPoint", id: r.id, index: i } });
            }}
          ><title>{r.points.length > MIN_REGION_POINTS ? "Drag to move · double-click or right-click to remove this corner" : "Drag to move (a region needs at least 3 corners)"}</title></circle>
        ))}
      </g>
    );
  };

  const selected = selectedId ? regions.find((r) => r.id === selectedId) : undefined;
  const closes = draft.length >= MIN_REGION_POINTS && !!cursor && distance(cursor, draft[0]) <= px(CLOSE_PX);

  return (
    <svg
      className={`pointer-events-none absolute left-0 top-0 overflow-visible ${active ? "z-30" : ""}`}
      width={1} height={1}
      /* Backdrop while another layer is active: decoration with nothing to operate, so it is hidden from a11y then. */
      aria-hidden={active ? undefined : "true"}
      aria-label={active ? "Region layer" : undefined}
    >
      {/* The drawing surface: a sheet over the whole world. It lies under the regions, so a press reaches it only on
          empty canvas — or anywhere once an outline is in progress, because the regions go deaf then. */}
      {canDraw && (
        <rect
          x={-100000} y={-100000} width={200000} height={200000} fill="transparent"
          style={{ pointerEvents: "all", cursor: drawing ? "crosshair" : "default" }}
          onPointerDown={onSheetDown}
          onPointerMove={drawing ? (e) => setCursor(toWorld(e.clientX, e.clientY)) : undefined}
          onPointerLeave={() => setCursor(null)}
          onDoubleClick={drawing ? (e) => { e.stopPropagation(); finishDraft(); } : undefined}
          // With a region selected, a right-click on empty canvas offers a new corner for it there.
          onContextMenu={!drawing && selected ? (e) => openRegionMenu(e, selected) : undefined}
        />
      )}
      {regions.map(shape)}
      {editable && selected && handles(selected)}

      {/* The outline in progress: the placed corners, the rubber band to the pointer and the closing edge. */}
      {draft.length > 0 && (
        <g style={{ pointerEvents: "none" }}>
          {draft.length >= 2 && (
            <path d={regionPath(cursor ? [...draft, cursor] : draft)} fill="rgba(37, 99, 235, 0.1)" stroke="none" />
          )}
          <path d={openPath(draft)} fill="none" stroke="#2563eb" strokeWidth={px(1.75)} strokeLinejoin="round" />
          {cursor && (
            <>
              <path d={openPath([draft[draft.length - 1], cursor])} fill="none" stroke="#2563eb" strokeWidth={px(1.75)} />
              {draft.length >= 2 && (
                <path
                  d={openPath([cursor, draft[0]])} fill="none"
                  stroke={closes ? "#2563eb" : "#60a5fa"} strokeWidth={px(closes ? 1.75 : 1.25)} strokeDasharray={`${px(5)} ${px(4)}`}
                />
              )}
            </>
          )}
          {draft.map((p, i) => (
            <circle
              key={i} cx={p.x} cy={p.y} r={px(i === 0 && closes ? 7 : 4)}
              fill={i === 0 ? (closes ? "#2563eb" : "var(--paper)") : "#2563eb"}
              stroke="#2563eb" strokeWidth={px(1.5)}
            />
          ))}
        </g>
      )}
    </svg>
  );
}
