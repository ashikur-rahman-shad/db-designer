"use client";
import { useRef } from "react";
import { snapPos } from "@/domain/factory";
import { normalizeQuery, searchedLayout, tableMatches } from "@/domain/search";
import { focusDimStrength } from "@/domain/viewOptions";
import type { TableModel } from "@/domain/types";
import { useEditor, useReadOnly, useScenarioFocus, useScenarioTables } from "@/store/editorStore";
import { TableCard } from "./TableCard";

/** Backdrop around a table focused from the Scenarios panel (see `focusDimStrength` for how dark it gets). */
const dimColor = (strength: number) => `rgba(var(--dim-rgb), ${strength})`;

/**
 * Click-to-deselect: clicking what is already selected (a table, or a column / group in it) deselects it — after a short
 * pause, because the first click of a double-click (which opens the table view) must not drop the selection. Any new
 * press on a table cancels a pending deselect. One timer for the canvas (one pointer).
 */
const DESELECT_DELAY = 250;
let pendingDeselect: ReturnType<typeof setTimeout> | undefined;
const cancelDeselect = () => { clearTimeout(pendingDeselect); pendingDeselect = undefined; };

/** Border + outward glow of a selected table, in the table's colour (box-shadows, so the layout does not move). */
export const selectedGlow = (color: string) =>
  `0 0 0 3px ${color}, 0 0 14px 4px color-mix(in srgb, ${color} 55%, transparent), 0 0 32px 8px color-mix(in srgb, ${color} 22%, transparent), 0 6px 16px -4px rgba(15, 23, 42, 0.3)`;

export function TableNode({ table }: { table: TableModel }) {
  const data = useEditor((s) => s.data);
  const sel = useEditor((s) => s.selection);
  const tableSelected = (sel?.type === "table" && sel.id === table.id) || (sel?.type === "tables" && sel.ids.includes(table.id));
  // A selected column / group of this table is highlighted; the table gets a lighter outline.
  const partId = (sel?.type === "column" || sel?.type === "group") && sel.tableId === table.id ? sel.id : null;
  const zoom = useEditor((s) => s.view.zoom);
  // Read-only (View / Simulate / an old version): the table can be selected and opened, not moved or resized.
  const readOnly = useReadOnly();
  const { select, toggleTableSelection, moveTables, updateTable, updateGroup, openDetail, openCanvasMenu } = useEditor.getState();
  // Dragging a header moves every selected table together (starts = their positions when the drag began).
  const drag = useRef<{ px: number; py: number; moved: boolean; collapseTo: string | null; starts: { id: string; x: number; y: number }[] } | null>(null);
  const resize = useRef<{ px: number; w: number; x: number } | null>(null);
  /** What was selected when this table was pressed (null = a press that cannot deselect: modifier key, other button). */
  const press = useRef<{ before: string; x: number; y: number } | null>(null);

  const q = normalizeQuery(useEditor((s) => s.search));
  const settings = useEditor((s) => s.settings);
  const layout = searchedLayout(data, table, q, settings);
  // The selected table is raised above the others while it stays selected (view-only; never saved).
  // A selected scenario highlights the tables its transactions write to and dims the others.
  const scenarioTables = useScenarioTables();
  const inScenario = !!scenarioTables?.has(table.id);
  // A step clicked in the Scenarios panel: its table gets a second, amber outline on top, and the rest of the canvas
  // is always pushed back behind it — that gesture means "show me this one", so it dims whatever the setting says
  // (which governs selecting on the diagram). Clicking elsewhere drops the scenario selection and with it the focus.
  const stepFocused = useScenarioFocus()?.tableId === table.id;
  const dimmed = (!!q && !tableMatches(table, q)) || (!!scenarioTables && !inScenario);

  return (
    <div
      data-table-id={table.id}
      // Each part selects itself (header / description -> table, row -> column / group); the node only keeps the canvas from panning.
      onPointerDown={(e) => e.stopPropagation()}
      onPointerDownCapture={(e) => {
        cancelDeselect();
        const plain = e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
        press.current = plain ? { before: JSON.stringify(useEditor.getState().selection), x: e.clientX, y: e.clientY } : null;
      }}
      onClick={(e) => {
        const p = press.current;
        press.current = null;
        if (e.detail >= 2) return cancelDeselect(); // second click of a double-click: keep the selection
        if (!p || Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 3) return; // a drag, not a click
        if ((e.target as HTMLElement).closest("[data-no-deselect], button, input, textarea, select")) return;
        // The press did not change the selection, so the clicked thing was already selected: toggle it off.
        if (JSON.stringify(useEditor.getState().selection) === p.before && p.before !== "null") {
          pendingDeselect = setTimeout(() => { pendingDeselect = undefined; select(null); }, DESELECT_DELAY);
        }
      }}
      onDoubleClick={() => { cancelDeselect(); openDetail(table.id); }}
      // Right-click: the press has already selected what is under the pointer (a column, a group, or the table), so
      // the menu is simply about that. The native menu never shows.
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancelDeselect();
        const sel = useEditor.getState().selection;
        const part = (sel?.type === "column" || sel?.type === "group") && sel.tableId === table.id;
        if (!part) select({ type: "table", id: table.id });
        openCanvasMenu({
          at: { x: e.clientX, y: e.clientY },
          target: part ? { type: sel.type, tableId: table.id, id: sel.id } : { type: "table", id: table.id },
        });
      }}
      className={`absolute overflow-hidden rounded-md shadow-md ${tableSelected ? "" : partId ? "ring-2 ring-blue-300" : inScenario ? "ring-4 ring-emerald-500" : "ring-1 ring-slate-300"} ${stepFocused ? "outline outline-4 outline-offset-4 outline-amber-400" : ""}`}
      style={{ left: table.x, top: table.y, width: layout.width, height: layout.height, opacity: dimmed ? 0.25 : 1,
        // Selected: a thick border in the table's own colour with a soft glow of the same colour around it.
        // Spotlight: a huge spread shadow darkens the rest of the canvas behind the focused table, plus a lift shadow.
        boxShadow: [
          tableSelected && selectedGlow(table.color),
          stepFocused && `0 0 0 50000px ${dimColor(focusDimStrength(settings))}, 0 24px 48px -12px rgba(15, 23, 42, 0.6)`,
        ].filter(Boolean).join(", ") || undefined,
        zIndex: tableSelected || partId ? 10 : stepFocused ? 5 : q || scenarioTables ? (dimmed ? 0 : 1) : undefined }}
    >
      <TableCard
        table={table}
        layout={layout}
        highlight={q}
        selectedId={partId}
        onSelect={(t, e) => {
          if (e.ctrlKey || e.metaKey) return toggleTableSelection(table.id); // Ctrl/Cmd+click: add to / remove from the selection
          select(t.kind === "table" ? { type: "table", id: table.id } : { type: t.kind, tableId: table.id, id: t.id });
        }}
        onToggleGroup={(id, collapsed) => updateGroup(table.id, id, { collapsed })}
        headerProps={{
          className: `select-none ${readOnly ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`,
          onPointerDown: (e) => {
            e.stopPropagation();
            if (e.ctrlKey || e.metaKey) { toggleTableSelection(table.id); return; } // no drag on Ctrl+click
            // Right-click selects the table (the menu follows) but never starts a drag.
            if (e.button !== 0) { select({ type: "table", id: table.id }); return; }
            const st = useEditor.getState();
            const multi = st.selection?.type === "tables" && st.selection.ids.includes(table.id) ? st.selection.ids : null;
            if (!multi) select({ type: "table", id: table.id }); // pressing a table of a multi-selection keeps it, so all can be dragged
            if (readOnly) return;
            const ids = multi ?? [table.id];
            drag.current = {
              px: e.clientX, py: e.clientY, moved: false, collapseTo: multi ? table.id : null,
              starts: st.data.tables.filter((t) => ids.includes(t.id)).map((t) => ({ id: t.id, x: t.x, y: t.y })),
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          },
          onPointerMove: (e) => {
            const d = drag.current;
            if (!d) return;
            const dx = (e.clientX - d.px) / zoom, dy = (e.clientY - d.py) / zoom;
            if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
            moveTables(d.starts.map((s) => ({ id: s.id, x: s.x + dx, y: s.y + dy })));
          },
          onPointerUp: () => {
            const d = drag.current;
            drag.current = null;
            // a plain click (no drag) on a table of a multi-selection selects just that table
            if (d && !d.moved && d.collapseTo) select({ type: "table", id: d.collapseTo });
          },
        }}
      />
      {/* Edge handles: drag to resize the width (snaps to the grid). The left handle keeps the right edge fixed. */}
      {!readOnly && (["left", "right"] as const).map((side) => (
        <div
          key={side}
          title="Drag to set a fixed width"
          data-no-deselect
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            select({ type: "table", id: table.id });
            resize.current = { px: e.clientX, w: layout.width, x: table.x };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const r = resize.current;
            if (!r) return;
            const dx = (e.clientX - r.px) / zoom;
            if (side === "right") {
              updateTable(table.id, { autoWidth: false, width: Math.max(160, snapPos(r.w + dx)) });
            } else {
              const width = Math.max(160, snapPos(r.w - dx));
              updateTable(table.id, { autoWidth: false, width, x: r.x + r.w - width });
            }
          }}
          onPointerUp={() => { resize.current = null; }}
          className={`absolute top-0 z-10 h-full w-2 cursor-ew-resize hover:bg-blue-500/30 ${side === "left" ? "left-0" : "right-0"}`}
        />
      ))}
    </div>
  );
}
