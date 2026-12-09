"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { duplicateTxRowIds, scenarioBlocks, scenarioGroupPath, scenarioGroups, transactionRows } from "@/domain/model";
import { type ScenarioDrag, scenarioDraggedIds, type ScenarioDropPlan, scenarioDropPlan, type ScenarioRow } from "@/domain/scenarioDrag";
import type { Scenario, ScenarioGroup, ScenarioNode } from "@/domain/types";
import { animateView } from "@/lib/animateView";
import { type ScenarioFocus, useEditor, useScenarioFocus, useReadOnly } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { IconButton } from "../atoms/IconButton";
import { DummyRowDetail } from "./DummyRowDetail";
import { blockRange, ScenarioBlockTable } from "./ScenarioBlockTable";

const WIDTH_KEY = "dbd.scenarioPanelWidth";
const MIN_W = 200;
const MAX_W = 640;
const DEFAULT_W = 320;
const clampW = (w: number) => Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));

/** Panel width, remembered in this browser (storage failures are ignored). */
function usePanelWidth() {
  const [width, setWidth] = useState(DEFAULT_W);
  useEffect(() => {
    try {
      const w = Number(localStorage.getItem(WIDTH_KEY));
      if (w) setWidth(clampW(w));
    } catch { /* private mode etc. */ }
  }, []);
  const save = (w: number) => { try { localStorage.setItem(WIDTH_KEY, String(w)); } catch { /* ignore */ } };
  return [width, setWidth, save] as const;
}

const FOLDER_PLUS = (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
    <path d="M1.5 4V12.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V5.5a1 1 0 0 0-1-1H8L6.5 2.5h-4a1 1 0 0 0-1 1Z" />
    <path d="M8 7v4M6 9h4" strokeLinecap="round" />
  </svg>
);

const Caret = ({ open }: { open: boolean }) => (
  <span className={`inline-block text-[10px] transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
);

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Moving this far (px) after pressing on a scenario / group turns the press into a drag. */
const DRAG_THRESHOLD = 4;
/** Auto scroll while dragging: height of the edge zones (px) and speed at / beyond the edge (px per second). */
const EDGE_ZONE = 60;
const MAX_SPEED = 1200;
const MIN_SPEED = 80;
/** Indent (px) per nesting level of the list (a group's list: ml-3 + 2px border + pl-1.5). */
const LEVEL_INDENT = 20;

type Drag = ScenarioDrag & { label: string };

/**
 * Pointer-driven drag and drop of the panel's rows (scenarios and group headers carry `data-scn-row`), like
 * columns and column groups in the table view: press on a row and move a few px to drag it; a press that does not
 * move stays a click. Near the top / bottom edge of the scroll area the list scrolls. Esc cancels.
 */
function useScenarioDrag({ listRef, scrollRef, onDrop }: {
  listRef: React.RefObject<HTMLDivElement | null>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onDrop: (d: ScenarioDrag, p: ScenarioDropPlan) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [plan, setPlan] = useState<ScenarioDropPlan | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const [belowEnd, setBelowEnd] = useState(false);
  const live = useRef({ onDrop });
  useEffect(() => { live.current = { onDrop }; });
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  /** The rows as drawn, in list coordinates (`y` 0 = top of the list). */
  const measure = (): ScenarioRow[] => {
    const list = listRef.current;
    if (!list) return [];
    const top = list.getBoundingClientRect().top;
    return [...list.querySelectorAll<HTMLElement>("[data-scn-row]")].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        kind: el.dataset.scnRow === "group" ? "group" : "scenario",
        id: el.dataset.id!,
        top: r.top - top,
        height: r.height,
        depth: Number(el.dataset.depth),
        parentId: el.dataset.parent || null,
        collapsed: el.dataset.collapsed === "true",
      };
    });
  };

  const begin = (d: Drag, at: { x: number; y: number }) => {
    stopRef.current?.();
    let pointer = at;
    let current: ScenarioDropPlan | null = null;
    let raf = 0;
    let last = performance.now();
    const recompute = () => {
      const list = listRef.current;
      if (!list) return;
      const y = pointer.y - list.getBoundingClientRect().top;
      const rows = measure();
      current = scenarioDropPlan(useEditor.getState().data.scenarioItems ?? [], rows, d, y);
      setPlan(current);
      const end = rows.length ? rows[rows.length - 1].top + rows[rows.length - 1].height : 0;
      setBelowEnd(y >= end);
    };
    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const el = scrollRef.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const zone = Math.min(EDGE_ZONE, r.height / 4);
        const fromTop = pointer.y - r.top;
        const fromBottom = r.bottom - pointer.y;
        const t = fromTop < zone ? Math.min(1, (zone - fromTop) / zone) : fromBottom < zone ? -Math.min(1, (zone - fromBottom) / zone) : 0;
        if (t) {
          const before = el.scrollTop;
          el.scrollTop += (t > 0 ? -1 : 1) * (MIN_SPEED + (MAX_SPEED - MIN_SPEED) * t * t) * (dt / 1000);
          if (el.scrollTop !== before) recompute();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => { pointer = { x: ev.clientX, y: ev.clientY }; setGhost(pointer); recompute(); };
    const stop = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key, true);
      scrollRef.current?.removeEventListener("scroll", recompute);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      stopRef.current = null;
      setDrag(null); setPlan(null); setGhost(null); setBelowEnd(false);
    };
    const up = () => { const p = current; stop(); if (p) live.current.onDrop(d, p); };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      stop();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key, true);
    scrollRef.current?.addEventListener("scroll", recompute);
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
    stopRef.current = stop;
    setDrag(d);
    setGhost(pointer);
    raf = requestAnimationFrame(tick);
    recompute();
  };

  /** pointerdown on a row: becomes a drag once the pointer moves; otherwise the click goes through. */
  const press = (e: React.PointerEvent, d: Drag) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || stopRef.current) return;
    if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
    const from = { x: e.clientX, y: e.clientY };
    const pmove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_THRESHOLD) return;
      cleanup();
      window.getSelection()?.removeAllRanges();
      // The click that ends the drag must not also select / toggle the row it lands on.
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      const release = () => setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      window.addEventListener("pointerup", release, { capture: true, once: true });
      window.addEventListener("pointercancel", release, { capture: true, once: true });
      begin(d, { x: ev.clientX, y: ev.clientY });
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

  return { drag, plan, ghost, belowEnd, press };
}

/** Drag props for a row: what it is (for measuring) and its press handler (none when read-only). */
type DragProps = { rowAttrs: Record<string, string>; onPointerDown?: (e: React.PointerEvent) => void; dragging: boolean };

/**
 * Left panel: the scenario tree, read-only except for its order. Scenario groups work like column groups: a group
 * holds an ordered list of scenarios and sub-groups, and both are **dragged** to reorder them or to move them in / out
 * of groups (groups into other groups too). Clicking a scenario (or a group) selects it — it is edited in the
 * Properties panel and the canvas highlights the tables its transactions write to. ▶ unfolds a scenario here into its
 * description and its steps, table by table; clicking a step highlights that row's table once more on the canvas.
 * Double-clicking a scenario selects and unfolds it. The panel is resizable by dragging its right edge.
 */
export function ScenarioPanel() {
  const open = useEditor((s) => s.scenarioPanelOpen);
  const data = useEditor((s) => s.data);
  const readOnly = useReadOnly();
  const selection = useEditor((s) => s.selection);
  const [width, setWidth, saveWidth] = usePanelWidth();
  const [shownDesc, setShownDesc] = useState<string[]>([]);
  // Scenario groups start collapsed; these are the ones opened with their ▶.
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dnd = useScenarioDrag({
    listRef, scrollRef,
    onDrop: (d, p) => {
      const st = useEditor.getState();
      st.moveScenarioNode(d.id, p.container, p.before);
      // Dropped into a folded group: unfold it (and the groups around it), so the row is seen in its new place.
      if (p.container) {
        const ids = scenarioGroupPath(useEditor.getState().data, p.container).map((g) => g.id);
        setOpenGroups((cur) => [...new Set([...cur, ...ids])]);
      }
    },
  });
  // Dummy row shown as column → value pairs beside the panel (click on a step; click it again to hide).
  const [rowDetail, setRowDetail] = useState<{ tableId: string; rowId: string } | null>(null);
  const closeRowDetail = useCallback(() => setRowDetail(null), []);
  const toggleRow: ToggleRow = useCallback((r) => {
    const shown = rowDetail?.rowId === r.rowId;
    setRowDetail(shown ? null : r);
    return !shown;
  }, [rowDetail]);
  if (!open) return null;
  const st = useEditor.getState();
  const items = data.scenarioItems ?? [];
  const byId = new Map((data.scenarios ?? []).map((s) => [s.id, s]));
  const scenarios = [...byId.values()];
  const groups = scenarioGroups(items);
  // Everything that can unfold: every scenario (description + steps), and the groups that have a description.
  const expandable = [...groups.filter((g) => g.description.trim()), ...scenarios];
  const toggle = (set: typeof setShownDesc, id: string) => set((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  const anyOpen = shownDesc.length > 0 || openGroups.length > 0;
  const selectedGroupId = selection?.type === "scenarioGroup" ? selection.id : null;
  // Rows that move with the dragged one (it and, for a group, its contents) are drawn faded.
  const moving = dnd.drag ? scenarioDraggedIds(items, dnd.drag) : new Set<string>();
  const dragProps = (kind: "scenario" | "group", id: string, label: string, depth: number, parentId: string | null, collapsed = false): DragProps => ({
    rowAttrs: { "data-scn-row": kind, "data-id": id, "data-depth": String(depth), "data-parent": parentId ?? "", "data-collapsed": String(collapsed) },
    onPointerDown: readOnly ? undefined : (e) => dnd.press(e, { kind, id, label }),
    dragging: moving.has(id),
  });

  const renderNodes = (nodes: ScenarioNode[], depth: number, parentId: string | null): React.ReactNode[] =>
    nodes.map((n) => {
      if (n.kind === "scenario") {
        const sc = byId.get(n.id);
        return sc && (
          <ScenarioItem
            key={sc.id} sc={sc} expanded={shownDesc.includes(sc.id)} toggle={() => toggle(setShownDesc, sc.id)} onToggleRow={toggleRow} openRowId={rowDetail?.rowId ?? null}
            dnd={dragProps("scenario", sc.id, `#${sc.number} ${sc.name}`, depth, parentId)}
          />
        );
      }
      return renderGroup(n, depth, parentId);
    });

  // A group header, then (unfolded) its contents in their order — groups nest like column groups do.
  const renderGroup = (g: ScenarioGroup, depth: number, parentId: string | null): React.ReactNode => {
    const subGroups = g.items.filter((x) => x.kind === "group").length;
    const members = g.items.length - subGroups;
    const folded = !openGroups.includes(g.id);
    const selected = g.id === selectedGroupId;
    const descOpen = shownDesc.includes(g.id);
    const parts = [subGroups > 0 && count(subGroups, "group", "groups"), count(members, "scenario", "scenarios")].filter(Boolean);
    const d = dragProps("group", g.id, g.name || "untitled group", depth, parentId, folded || g.items.length === 0);
    return (
      <li key={g.id} aria-label={`Scenario group ${g.name || "untitled"}`} className={d.dragging ? "opacity-40" : ""}>
        <div {...d.rowAttrs} onPointerDown={d.onPointerDown} className={readOnly ? "" : "cursor-grab"}>
          <div className={`flex items-start gap-1 rounded-md border p-1 ${selected ? "border-emerald-400 bg-emerald-50" : "border-transparent bg-slate-100 hover:bg-slate-200/70"}`}>
            <IconButton
              onClick={() => toggle(setOpenGroups, g.id)} aria-expanded={!folded}
              title={folded ? "Show its contents" : "Hide its contents"} aria-label="Show / hide the group's contents"
              className="mt-0.5 shrink-0" data-no-drag
            ><Caret open={!folded} /></IconButton>
            <button
              type="button" aria-pressed={selected}
              onClick={() => st.select(selected ? null : { type: "scenarioGroup", id: g.id })}
              className="min-w-0 flex-1 cursor-[inherit] select-none rounded px-1 py-0.5 text-left text-sm"
              title={`${selected ? "Click to deselect" : "Click to select the group and highlight all its tables (sub-groups included)"}${readOnly ? "" : " · drag to move it"}`}
            >
              <span className={`break-words font-semibold ${g.name ? "text-slate-800" : "italic text-slate-400"}`}>{g.name || "untitled group"}</span>
              <span className="mt-0.5 block text-[11px] text-slate-500">{parts.join(" · ")}</span>
            </button>
            {g.description.trim() && (
              <IconButton
                onClick={() => toggle(setShownDesc, g.id)} aria-expanded={descOpen}
                title={descOpen ? "Hide description" : "Show description"} aria-label="Show / hide description"
                className="mt-0.5 shrink-0 text-[10px]" data-no-drag
              >ⓘ</IconButton>
            )}
          </div>
          {descOpen && <p className="whitespace-pre-wrap break-words px-2 pb-1 pt-1 text-xs text-slate-600">{g.description}</p>}
        </div>
        {!folded && (
          <ul className="ml-3 mt-1 space-y-1 border-l-2 border-slate-200 pl-1.5">
            {renderNodes(g.items, depth + 1, g.id)}
            {g.items.length === 0 && (
              <li className="px-1 py-0.5 text-xs italic text-slate-400">Empty — drag scenarios or groups here.</li>
            )}
          </ul>
        )}
      </li>
    );
  };

  const plan = dnd.plan;
  const intoName = plan?.intoId ? groups.find((g) => g.id === plan.intoId)?.name || "untitled group" : null;

  return (
    <>
    <aside aria-label="Scenarios panel" style={{ width }} className="relative flex shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h2 className="text-sm font-bold">Scenarios</h2>
        <span className="text-xs text-slate-400">({scenarios.length})</span>
        <div className="ml-auto flex items-center gap-1">
          {(expandable.length > 0 || groups.length > 0) && (
            <Button
              size="sm" variant="ghost"
              onClick={() => {
                // Collapse all: every group, scenario and description. Expand all: every group and scenario.
                setShownDesc(anyOpen ? [] : expandable.map((s) => s.id));
                setOpenGroups(anyOpen ? [] : groups.map((g) => g.id));
              }}
              title={anyOpen ? "Collapse every scenario group, scenario and description" : "Open every scenario group and unfold every scenario (description and steps)"}
            >{anyOpen ? "Collapse all" : "Expand all"}</Button>
          )}
          <IconButton
            disabled={readOnly}
            onClick={() => { const id = st.addScenarioGroup(); st.select({ type: "scenarioGroup", id }); st.setPanelOpen(true); }}
            title="New scenario group (edit it in the Properties panel)" aria-label="New scenario group"
          >{FOLDER_PLUS}</IconButton>
          <IconButton
            disabled={readOnly}
            onClick={() => { const id = st.addScenario(); st.select({ type: "scenario", id }); st.setPanelOpen(true); }}
            title="New scenario (edit it in the Properties panel)" aria-label="New scenario"
          >＋</IconButton>
          <IconButton onClick={() => st.setScenarioPanelOpen(false)} title="Hide Scenarios panel (Ctrl/⌘+Shift+B)" aria-label="Hide Scenarios panel">✕</IconButton>
        </div>
      </div>
      <div ref={scrollRef} className="scroll-thin min-h-0 flex-1 overflow-y-auto p-2">
        <div ref={listRef} className="relative">
          <ul className="space-y-1">{renderNodes(items, 0, null)}</ul>
          {/* Drop feedback: the insertion line at the target's level, or the group header it drops into. */}
          {plan && !plan.intoId && (
            <div className="pointer-events-none absolute right-0 z-20 h-[3px] -translate-y-1/2 rounded-full bg-blue-600" style={{ top: plan.y, left: plan.indent * LEVEL_INDENT }}>
              <span className="absolute -left-1 -top-[3px] h-[9px] w-[9px] rounded-full border-2 border-blue-600 bg-white" />
            </div>
          )}
          {plan?.intoId && (() => {
            const el = listRef.current?.querySelector<HTMLElement>(`[data-scn-row][data-id="${CSS.escape(plan.intoId)}"]`);
            const top = listRef.current?.getBoundingClientRect().top ?? 0;
            const r = el?.getBoundingClientRect();
            return r && <div className="pointer-events-none absolute inset-x-0 rounded-md bg-blue-500/15 ring-2 ring-inset ring-blue-600" style={{ top: r.top - top, height: r.height, left: plan.indent * LEVEL_INDENT - LEVEL_INDENT }} />;
          })()}
        </div>
        {dnd.drag && (
          <div className={`mt-2 flex h-10 items-center justify-center rounded-md border-2 border-dashed text-xs ${dnd.belowEnd && plan ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 text-slate-400"}`}>
            Drop here: end of the list, outside any group
          </div>
        )}
        {scenarios.length === 0 && groups.length === 0 && (
          <p className="p-1 text-sm italic text-slate-400">
            No scenarios yet. A scenario is a numbered story made of transactions — the transaction nos typed in the tables&apos; dummy data.
            Click ＋ to add one (or the folder to add a group of scenarios); they are edited in the Properties panel.
          </p>
        )}
      </div>
      {dnd.drag && dnd.ghost && (
        <div className="pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-md bg-slate-800 px-2 py-1 text-xs text-white shadow-lg dark:bg-slate-300" style={{ left: dnd.ghost.x + 14, top: dnd.ghost.y + 10 }}>
          <span className="text-white/60">{dnd.drag.kind === "group" ? "Group" : "Scenario"}</span>
          <span className="font-semibold">{dnd.drag.label.trim() || "(untitled)"}</span>
          {intoName && <span className="text-blue-300">→ into {intoName}</span>}
          {!plan && <span className="text-white/50">(no change)</span>}
        </div>
      )}
      {/* Resize handle: drag the right edge (double-click resets). */}
      <div
        role="separator" aria-orientation="vertical" aria-label="Resize Scenarios panel" aria-valuenow={width} aria-valuemin={MIN_W} aria-valuemax={MAX_W}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-blue-400/40 focus:bg-blue-400/40 focus:outline-none"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, w: width }; }}
        onPointerMove={(e) => { if (drag.current) setWidth(clampW(drag.current.w + e.clientX - drag.current.x)); }}
        onPointerUp={() => { if (drag.current) { drag.current = null; saveWidth(width); } }}
        onDoubleClick={() => { setWidth(DEFAULT_W); saveWidth(DEFAULT_W); }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const w = clampW(width + (e.key === "ArrowRight" ? 20 : -20));
          setWidth(w);
          saveWidth(w);
        }}
      />
    </aside>
    {/* The row preview is a panel of its own beside this one: it pushes the canvas aside instead of covering it. */}
    {rowDetail && <DummyRowDetail key={rowDetail.rowId} tableId={rowDetail.tableId} rowId={rowDetail.rowId} onClose={closeRowDetail} />}
    </>
  );
}

/**
 * One scenario of the list. Click: select / deselect (the diagram highlights its tables);
 * double-click: select and unfold it. ▶ unfolds it into its description and its steps.
 */
/** Shows the row's preview, or hides it if it is the one shown; returns whether it is now shown. */
type ToggleRow = (r: { tableId: string; rowId: string }) => boolean;

function ScenarioItem({ sc, expanded, toggle, onToggleRow, openRowId, dnd }: { sc: Scenario; expanded: boolean; toggle: () => void; onToggleRow: ToggleRow; openRowId: string | null; dnd: DragProps }) {
  const data = useEditor((s) => s.data);
  const selected = useEditor((s) => s.selection?.type === "scenario" && s.selection.id === sc.id);
  const focus = useScenarioFocus();
  const st = useEditor.getState();
  // Single click selects / deselects (the diagram highlights its tables); ▶ unfolds its steps here. Double-click
  // selects it and unfolds it (its two clicks have toggled the selection on and off again).
  const click = () => st.select(selected ? null : { type: "scenario", id: sc.id });
  const doubleClick = () => {
    st.select({ type: "scenario", id: sc.id });
    if (!expanded) toggle();
  };
  const steps = sc.transactionNos.reduce((n, tx) => n + transactionRows(data, tx).length, 0);
  return (
    <li {...dnd.rowAttrs} className={`rounded-md border ${selected ? "border-emerald-400 bg-emerald-50" : expanded ? "border-slate-200" : "border-transparent hover:bg-slate-50"} ${dnd.dragging ? "opacity-40" : ""}`}>
      <div className={`flex items-start gap-1 p-1 ${dnd.onPointerDown ? "cursor-grab" : ""}`} onPointerDown={dnd.onPointerDown}>
        <button
          type="button" onClick={click} onDoubleClick={doubleClick}
          aria-pressed={selected}
          className="min-w-0 flex-1 cursor-[inherit] select-none rounded px-1 py-0.5 text-left text-sm"
          title={`${selected ? "Click to deselect" : "Click to select and highlight its tables on the diagram"} · double-click to select it and show its steps${dnd.onPointerDown ? " · drag to move it" : ""}`}
        >
          <span className="mono font-semibold text-emerald-800">#{sc.number}</span>{" "}
          <span className={`break-words ${sc.name ? "" : "italic text-slate-400"}`}>{sc.name || "untitled"}</span>
          <span className="mt-0.5 block text-[11px] text-slate-400">
            {count(sc.transactionNos.length, "transaction", "transactions")} · {count(steps, "row", "rows")}
          </span>
        </button>
        <IconButton
          onClick={toggle} aria-expanded={expanded}
          title={expanded ? "Fold" : "Unfold: description and steps"} aria-label="Show / hide description and steps"
          className="mt-0.5 shrink-0" data-no-drag
        ><Caret open={expanded} /></IconButton>
      </div>
      {expanded && (
        <>
          {sc.description.trim() && <p className="whitespace-pre-wrap break-words px-2 pb-2 text-xs text-slate-600">{sc.description}</p>}
          <CompactSteps sc={sc} selected={selected} focus={selected ? focus : null} onToggleRow={onToggleRow} openRowId={openRowId} />
        </>
      )}
    </li>
  );
}

/**
 * A scenario's steps, block by block (Tx, Sub, Action and Step only). Clicking a block's table name highlights that
 * table on the canvas (selecting the scenario first if needed); clicking a row shows its values beside the panel and
 * highlights it, and clicking it again hides both.
 */
function CompactSteps({ sc, selected, focus, onToggleRow, openRowId }: { sc: Scenario; selected: boolean; focus: ScenarioFocus | null; onToggleRow: ToggleRow; openRowId: string | null }) {
  const data = useEditor((s) => s.data);
  const blocks = scenarioBlocks(data, sc.transactionNos);
  const dup = duplicateTxRowIds(data);
  if (blocks.length === 0) {
    return (
      <p className="px-2 pb-2 text-xs italic text-slate-400">
        {sc.transactionNos.length === 0 ? "No transactions yet (add them in the Properties panel)." : "Its transactions have no dummy rows yet."}
      </p>
    );
  }
  const focusOn = (tableId: string, rowId: string | null) => {
    const st = useEditor.getState();
    if (!selected) st.select({ type: "scenario", id: sc.id });
    const before = useEditor.getState().scenarioFocus;
    st.focusScenarioRow({ scenarioId: sc.id, tableId, rowId });
    if (useEditor.getState().scenarioFocus && before !== useEditor.getState().scenarioFocus) revealTable(tableId);
  };
  return (
    <div className="space-y-1.5 px-1 pb-1.5" aria-label={`Steps of scenario ${sc.number}`}>
      {blocks.map((b) => {
        const tableFocused = focus?.tableId === b.table.id;
        const headerFocused = tableFocused && focus?.rowId === null;
        return (
          <div key={`${b.table.id}-${b.rows[0].id}`} className={`overflow-hidden rounded bg-white ring-1 ${tableFocused ? "ring-2 ring-amber-500" : "ring-slate-300"}`}>
            <button
              type="button" onClick={() => focusOn(b.table.id, null)} aria-pressed={headerFocused}
              title={headerFocused ? "Click to remove the highlight" : "Click to highlight this table on the canvas"}
              className={`flex w-full items-center gap-2 px-1.5 py-0.5 text-left text-white hover:brightness-110 ${headerFocused ? "underline decoration-2 underline-offset-2" : ""}`}
              style={{ background: b.table.color }}
            >
              <span className="mono min-w-0 truncate text-[11px] font-semibold">{b.table.name}</span>
              <span className="mono ml-auto shrink-0 text-[10px] opacity-80">{blockRange(b)}</span>
            </button>
            <div className="scroll-thin overflow-x-auto">
              <ScenarioBlockTable block={b} dup={dup} metaOnly focusRowId={openRowId ?? focus?.rowId ?? null}
                onRowClick={(r) => {
                  const shown = onToggleRow({ tableId: b.table.id, rowId: r.id });
                  // Keep the canvas highlight in step with the preview.
                  const focused = selected && useEditor.getState().scenarioFocus?.rowId === r.id;
                  if (shown !== focused) focusOn(b.table.id, r.id);
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Pans the canvas so a table that is (partly) off-screen comes into view: centred, or its top shown if taller than the canvas. */
function revealTable(tableId: string) {
  const canvas = document.querySelector("[data-canvas]")?.getBoundingClientRect();
  const node = document.querySelector(`[data-table-id="${CSS.escape(tableId)}"]`)?.getBoundingClientRect();
  if (!canvas || !node) return;
  const M = 24;
  const inside = node.left >= canvas.left + M && node.right <= canvas.right - M && node.top >= canvas.top + M && node.bottom <= canvas.bottom - M;
  if (inside) return;
  const shift = (start: number, size: number, cStart: number, cSize: number) =>
    size > cSize - 2 * M ? cStart + M - start : cStart + (cSize - size) / 2 - start;
  const { view } = useEditor.getState();
  animateView({ x: view.x + shift(node.left, node.width, canvas.left, canvas.width), y: view.y + shift(node.top, node.height, canvas.top, canvas.height) });
}
