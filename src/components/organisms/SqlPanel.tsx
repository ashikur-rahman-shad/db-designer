"use client";
import { useEffect, useRef, useState } from "react";
import { startSimulation, useSimulationOutdated } from "@/lib/simulationApi";
import { useSqlTabs, type SqlTab } from "@/lib/sqlTabs";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { IconButton } from "../atoms/IconButton";
import { ResultGrid } from "./SimGrid";
import { SqlEditor } from "./SqlEditor";

const SUGGEST_KEY = "dbd.sqlSuggest";

const WIDTH_KEY = "dbd.sqlPanelWidth";
const MIN_W = 320;
const MAX_W = 960;
const DEFAULT_W = 448;
const clampW = (w: number) => Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));

/**
 * The SQL panel: the left panel while the simulation is on (in the Scenarios panel's place; the same menu-bar button
 * and Ctrl/⌘+Shift+B toggle it). Several tabs, each with its own query and result: Ctrl/⌘+Enter runs the tab's query (or only the selected text);
 * several statements run in order. Resizable from its right edge.
 */
export function SqlPanel() {
  const sim = useEditor((s) => s.simulation);
  // The left panel's shown / hidden state, shared with the Scenarios panel (switching modes keeps it).
  const open = useEditor((s) => s.scenarioPanelOpen);
  const designId = useEditor((s) => s.id);
  const outdated = useSimulationOutdated();
  const { tabs, activeId, loadFor } = useSqlTabs();
  const [width, setWidth] = useState(() => {
    try { return clampW(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_W); } catch { return DEFAULT_W; }
  });
  const drag = useRef<{ x: number; w: number } | null>(null);
  const saveWidth = (w: number) => { try { localStorage.setItem(WIDTH_KEY, String(w)); } catch { /* ignore */ } };

  useEffect(() => { if (designId) loadFor(designId); }, [designId, loadFor]);

  if (!open || sim.status === "off") return null;
  const info = sim.info;
  const starting = sim.status === "starting";
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  const reset = async () => {
    if (!confirm("Rebuild the simulation database from the design? Everything added to it is dropped; it starts again with the dummy data.")) return;
    await startSimulation(true);
  };

  return (
    <aside aria-label="SQL panel" style={{ width }} className="relative flex shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h2 className="text-sm font-bold">SQL</h2>
        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">Simulation</span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" disabled={starting} onClick={reset} title="Drop everything and rebuild the database from the design, with the dummy data">Reset data</Button>
          <IconButton onClick={() => useEditor.getState().setScenarioPanelOpen(false)} title="Hide SQL panel (Ctrl/⌘+Shift+B)" aria-label="Hide SQL panel">✕</IconButton>
        </div>
      </div>

      <div className="shrink-0 space-y-1.5 border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
        {starting ? <p className="animate-pulse">Preparing the simulation database…</p> : info && (
          <p>
            <span className="mono text-slate-700">simulation/{info.file}</span>
            {" · "}{info.state === "kept" ? "kept (schema unchanged)" : info.state === "created" ? "created" : "rebuilt"}
            {info.builtAt && <> · built {new Date(info.builtAt).toLocaleString()}</>}
          </p>
        )}
        {outdated && !starting && (
          <div className="flex items-center gap-2 rounded bg-amber-50 px-2 py-1.5 text-amber-900">
            <span className="flex-1">The design&apos;s schema changed since this database was built.</span>
            <Button size="sm" onClick={() => void startSimulation()} title="Rebuild with the new schema (the simulation data is dropped)">Rebuild</Button>
          </div>
        )}
        {info && info.warnings.length > 0 && (
          <details className="rounded bg-amber-50/60 px-2 py-1 text-amber-900">
            <summary className="cursor-pointer select-none">{info.warnings.length} {info.warnings.length === 1 ? "note" : "notes"} from building it</summary>
            <ul className="scroll-thin mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-4">
              {info.warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}
            </ul>
          </details>
        )}
      </div>

      <TabStrip />
      {active && <TabBody key={active.id} tab={active} disabled={starting} />}

      {/* Resize handle: drag the right edge (double-click resets). */}
      <div
        role="separator" aria-orientation="vertical" aria-label="Resize SQL panel" aria-valuenow={width} aria-valuemin={MIN_W} aria-valuemax={MAX_W}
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
  );
}

/** The tabs: click to switch, double-click a title to rename it, ✕ closes, ＋ adds one. */
function TabStrip() {
  const { tabs, activeId, runs, add, close, rename, activate } = useSqlTabs();
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div role="tablist" aria-label="SQL tabs" className="scroll-thin flex shrink-0 items-end gap-0.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-2 pt-1.5">
      {tabs.map((t) => {
        const on = t.id === activeId;
        const busy = runs[t.id]?.running;
        const failed = !!(runs[t.id]?.result?.error || runs[t.id]?.failure);
        return (
          <div
            key={t.id}
            className={`group flex shrink-0 items-center gap-1 rounded-t-md border border-b-0 px-2 py-1 text-xs ${on ? "-mb-px border-slate-200 bg-white font-semibold text-slate-800" : "border-transparent text-slate-500 hover:bg-slate-100"}`}
          >
            {editing === t.id ? (
              <input
                autoFocus defaultValue={t.title} aria-label="Tab name"
                onBlur={(e) => { rename(t.id, e.target.value); setEditing(null); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") { e.stopPropagation(); setEditing(null); }
                }}
                className="w-24 rounded border border-blue-300 px-1 text-xs font-normal focus:outline-none"
              />
            ) : (
              <button
                type="button" role="tab" aria-selected={on}
                onClick={() => activate(t.id)} onDoubleClick={() => setEditing(t.id)}
                title="Double-click to rename"
                className="max-w-36 truncate"
              >
                {busy && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500 align-middle" />}
                {!busy && failed && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-red-500 align-middle" />}
                {t.title}
              </button>
            )}
            <button
              type="button" onClick={() => close(t.id)}
              aria-label={`Close ${t.title}`} title={tabs.length > 1 ? "Close tab" : "Clear tab"}
              className={`rounded px-0.5 leading-none text-slate-400 hover:bg-slate-200 hover:text-slate-700 ${on ? "" : "opacity-0 group-hover:opacity-100"}`}
            >✕</button>
          </div>
        );
      })}
      <button type="button" onClick={add} title="New tab" aria-label="New SQL tab" className="mb-1 ml-0.5 shrink-0 rounded px-1.5 text-sm leading-none text-slate-500 hover:bg-slate-200">＋</button>
    </div>
  );
}

/** One tab: its query editor, Run button and the result of its last run. */
function TabBody({ tab, disabled }: { tab: SqlTab; disabled: boolean }) {
  const { setSql, run, clear } = useSqlTabs();
  const r = useSqlTabs((s) => s.runs[tab.id]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const result = r?.result ?? null;
  const failure = r?.failure ?? null;
  const running = !!r?.running;
  // Live suggestions while typing (on by default; remembered in this browser).
  const [suggest, setSuggest] = useState(() => {
    try { return localStorage.getItem(SUGGEST_KEY) !== "0"; } catch { return true; }
  });
  const toggleSuggest = (on: boolean) => {
    setSuggest(on);
    try { localStorage.setItem(SUGGEST_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };

  useEffect(() => { editor.current?.focus(); }, []);

  const go = () => {
    // Not while the database is still being built (the shortcut must not get around the disabled Run button).
    if (disabled) return;
    // With text selected, only the selection runs.
    const el = editor.current;
    const text = el && el.selectionEnd > el.selectionStart ? tab.sql.slice(el.selectionStart, el.selectionEnd) : tab.sql;
    void run(tab.id, text);
  };

  return (
    <>
      <div className="shrink-0 border-b border-slate-200 p-2">
        <SqlEditor ref={editor} value={tab.sql} onChange={(v) => setSql(tab.id, v)} onRun={go} suggest={suggest} />
        <div className="mt-1.5 flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={go} disabled={running || disabled || !tab.sql.trim()} title="Run (Ctrl/⌘+Enter)">
            {running ? "Running…" : "▶ Run"}
          </Button>
          <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-600" title="Suggest tables, columns, keywords and functions while typing (Tab / Enter accepts, Ctrl+Space opens the list)">
            <input type="checkbox" checked={suggest} onChange={(e) => toggleSuggest(e.target.checked)} />
            Suggestions
          </label>
          <span className="hidden text-[11px] text-slate-400 xl:inline">SQLite · several statements run in order</span>
          {(result || failure) && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => clear(tab.id)}>Clear</Button>}
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-2" aria-label="Results">
        {failure && <p className="rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">{failure}</p>}
        {result?.results.map((x, i) => (
          <section key={i} className="overflow-hidden rounded border border-slate-200">
            <header className="flex items-baseline gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1 text-[11px]">
              <code className="mono min-w-0 flex-1 truncate text-slate-600" title={x.sql}>{x.sql.replace(/\s+/g, " ")}</code>
              <span className="shrink-0 text-slate-500">
                {x.rows
                  ? `${x.rows.length}${x.truncated ? "+" : ""} ${x.rows.length === 1 ? "row" : "rows"}`
                  : `${x.changes} ${x.changes === 1 ? "row" : "rows"} changed`}
                {" · "}{x.ms < 1 ? "<1" : Math.round(x.ms)} ms
              </span>
            </header>
            {x.rows && (x.columns?.length ? (
              <div className="scroll-thin max-h-80 overflow-auto">
                <ResultGrid columns={x.columns} rows={x.rows} />
                {x.truncated && <p className="px-2 py-1 text-[11px] text-slate-400">Only the first {x.rows.length} rows are shown.</p>}
              </div>
            ) : <p className="px-2 py-1 text-[11px] italic text-slate-400">No columns.</p>)}
            {x.rows && x.rows.length === 0 && x.columns?.length ? <p className="px-2 py-1 text-[11px] italic text-slate-400">No rows.</p> : null}
            {!x.rows && x.lastInsertRowid !== undefined && x.changes ? (
              <p className="px-2 py-1 text-[11px] text-slate-500">Last inserted rowid: <span className="mono">{String(x.lastInsertRowid)}</span></p>
            ) : null}
          </section>
        ))}
        {result?.error && (
          <section className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-800">
            <p className="font-semibold">Statement {result.error.index + 1} failed{result.results.length ? " (the ones before it ran)" : ""}:</p>
            <p className="mono mt-0.5 break-words">{result.error.message}</p>
            <code className="mono mt-1 block truncate text-[11px] text-red-600/80" title={result.error.sql}>{result.error.sql.replace(/\s+/g, " ")}</code>
          </section>
        )}
        {result && !result.error && result.results.length === 0 && <p className="text-xs italic text-slate-400">Nothing to run.</p>}
        {!result && !failure && (
          <p className="px-1 text-xs text-slate-400">
            Runs against the simulation database: a SQLite copy of this design, filled with its dummy data. Each tab keeps its
            own query and result.
          </p>
        )}
      </div>
    </>
  );
}
