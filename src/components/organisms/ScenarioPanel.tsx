"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { duplicateTxRowIds, scenarioBlocks, transactionRows } from "@/domain/model";
import type { Scenario } from "@/domain/types";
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

/**
 * Left panel: scenario groups and scenarios, read-only. Clicking a scenario (or a group) selects it — it is edited in
 * the Properties panel and the canvas highlights the tables its transactions write to. ▶ unfolds a scenario here
 * into its description and its steps, table by table (the tables); clicking a step highlights that
 * row's table once more on the canvas. Double-clicking a scenario selects and unfolds it. The panel is
 * resizable by dragging its right edge.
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
  const scenarios = [...(data.scenarios ?? [])].sort((a, b) => a.number - b.number);
  const groups = data.scenarioGroups ?? [];
  const groupIds = new Set(groups.map((g) => g.id));
  const ungrouped = scenarios.filter((s) => !s.groupId || !groupIds.has(s.groupId));
  // Everything that can unfold: every scenario (description + steps), and the groups that have a description.
  const expandable = [...groups.filter((g) => g.description.trim()), ...scenarios];
  const toggle = (set: typeof setShownDesc, id: string) => set((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  const anyOpen = shownDesc.length > 0 || openGroups.length > 0;
  const selectedGroupId = selection?.type === "scenarioGroup" ? selection.id : null;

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
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-2">
        <ul className="space-y-1">
          {groups.map((g) => {
            const members = scenarios.filter((s) => s.groupId === g.id);
            const folded = !openGroups.includes(g.id);
            const selected = g.id === selectedGroupId;
            const descOpen = shownDesc.includes(g.id);
            return (
              <li key={g.id} aria-label={`Scenario group ${g.name || "untitled"}`}>
                <div className={`flex items-start gap-1 rounded-md border p-1 ${selected ? "border-emerald-400 bg-emerald-50" : "border-transparent bg-slate-100 hover:bg-slate-200/70"}`}>
                  <IconButton
                    onClick={() => toggle(setOpenGroups, g.id)} aria-expanded={!folded}
                    title={folded ? "Show its scenarios" : "Hide its scenarios"} aria-label="Show / hide the group's scenarios"
                    className="mt-0.5 shrink-0"
                  ><Caret open={!folded} /></IconButton>
                  <button
                    type="button" aria-pressed={selected}
                    onClick={() => st.select(selected ? null : { type: "scenarioGroup", id: g.id })}
                    className="min-w-0 flex-1 select-none rounded px-1 py-0.5 text-left text-sm"
                    title={selected ? "Click to deselect" : "Click to select the group and highlight all its tables"}
                  >
                    <span className={`break-words font-semibold ${g.name ? "text-slate-800" : "italic text-slate-400"}`}>{g.name || "untitled group"}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">{count(members.length, "scenario", "scenarios")}</span>
                  </button>
                  {g.description.trim() && (
                    <IconButton
                      onClick={() => toggle(setShownDesc, g.id)} aria-expanded={descOpen}
                      title={descOpen ? "Hide description" : "Show description"} aria-label="Show / hide description"
                      className="mt-0.5 shrink-0 text-[10px]"
                    >ⓘ</IconButton>
                  )}
                </div>
                {descOpen && <p className="whitespace-pre-wrap break-words px-2 pb-1 pt-1 text-xs text-slate-600">{g.description}</p>}
                {!folded && (
                  <ul className="ml-3 mt-1 space-y-1 border-l-2 border-slate-200 pl-1.5">
                    {members.map((sc) => <ScenarioItem key={sc.id} sc={sc} expanded={shownDesc.includes(sc.id)} toggle={() => toggle(setShownDesc, sc.id)} onToggleRow={toggleRow} openRowId={rowDetail?.rowId ?? null} />)}
                    {members.length === 0 && <li className="px-1 py-0.5 text-xs italic text-slate-400">No scenarios yet — pick this group in a scenario&apos;s properties.</li>}
                  </ul>
                )}
              </li>
            );
          })}
          {groups.length > 0 && ungrouped.length > 0 && (
            <li className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Ungrouped</li>
          )}
          {ungrouped.map((sc) => <ScenarioItem key={sc.id} sc={sc} expanded={shownDesc.includes(sc.id)} toggle={() => toggle(setShownDesc, sc.id)} onToggleRow={toggleRow} openRowId={rowDetail?.rowId ?? null} />)}
        </ul>
        {scenarios.length === 0 && groups.length === 0 && (
          <p className="p-1 text-sm italic text-slate-400">
            No scenarios yet. A scenario is a numbered story made of transactions — the transaction nos typed in the tables&apos; dummy data.
            Click ＋ to add one (or the folder to add a group of scenarios); they are edited in the Properties panel.
          </p>
        )}
      </div>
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

function ScenarioItem({ sc, expanded, toggle, onToggleRow, openRowId }: { sc: Scenario; expanded: boolean; toggle: () => void; onToggleRow: ToggleRow; openRowId: string | null }) {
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
    <li className={`rounded-md border ${selected ? "border-emerald-400 bg-emerald-50" : expanded ? "border-slate-200" : "border-transparent hover:bg-slate-50"}`}>
      <div className="flex items-start gap-1 p-1">
        <button
          type="button" onClick={click} onDoubleClick={doubleClick}
          aria-pressed={selected}
          className="min-w-0 flex-1 select-none rounded px-1 py-0.5 text-left text-sm"
          title={`${selected ? "Click to deselect" : "Click to select and highlight its tables on the diagram"} · double-click to select it and show its steps`}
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
          className="mt-0.5 shrink-0"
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
