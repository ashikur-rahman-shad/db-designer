"use client";
import { useState } from "react";
import { selectedTableIds, useEditor } from "@/store/editorStore";
import { useSimPage } from "@/lib/simulationApi";
import { Button } from "../atoms/Button";
import { IconButton } from "../atoms/IconButton";
import { friendlyName, ResultGrid, TransposedGrid } from "./SimGrid";
import { SimRowFormModal } from "./SimRowFormModal";

const PAGE_SIZE = 20;
const SWAP_KEY = "dbd.simSwapRowsColumns";
const FRIENDLY_KEY = "dbd.simFriendlyNames";
/** Wider than the Properties panel (w-96): the values need the room. */
const WIDTH = "w-[34rem] max-w-[45vw]";

/**
 * The Properties panel while the simulation is on: the selected table's rows in the simulation database, compact and
 * paged, with "Add row" (entry form) and "Open" (the full data view, like double-clicking the table).
 */
export function SimTablePanel() {
  const selection = useEditor((s) => s.selection);
  const tables = useEditor((s) => s.data.tables);
  const ids = selectedTableIds(selection);
  const table = ids.length === 1 ? tables.find((t) => t.id === ids[0]) : undefined;
  const { res, error, loading, setPage, reload } = useSimPage(table?.name, PAGE_SIZE);
  const [formOpen, setFormOpen] = useState(false);
  // Columns as lines, rows as columns (on by default; remembered in this browser).
  const [swap, setSwap] = useState(() => {
    try { return localStorage.getItem(SWAP_KEY) !== "0"; } catch { return true; }
  });
  // Column names with spaces instead of underscores / hyphens (off by default; remembered in this browser).
  const [friendly, setFriendly] = useState(() => {
    try { return localStorage.getItem(FRIENDLY_KEY) === "1"; } catch { return false; }
  });
  const toggleFriendly = (on: boolean) => {
    setFriendly(on);
    try { localStorage.setItem(FRIENDLY_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };
  const label = friendly ? friendlyName : undefined;
  const toggleSwap = (on: boolean) => {
    setSwap(on);
    try { localStorage.setItem(SWAP_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };
  const st = useEditor.getState();

  const close = (
    <IconButton className="ml-auto" onClick={() => st.setPanelOpen(false)} title="Hide Values panel (Ctrl/⌘+B)" aria-label="Hide Values panel">✕</IconButton>
  );

  if (!table) {
    return (
      <aside aria-label="Properties panel" className={`scroll-thin ${WIDTH} shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-3`}>
        <div className="mb-3 flex items-center border-b border-slate-200 pb-2">
          <h2 className="text-sm font-bold">Values</h2>
          {close}
        </div>
        <p className="mb-3 text-xs text-slate-500">
          {ids.length > 1 ? "Several tables are selected: select one to see its rows." : "Select a table to see its rows in the simulation database. Double-click a table for the full view."}
        </p>
        <ul className="space-y-1">
          {tables.map((t) => (
            <li key={t.id}>
              <button
                type="button" onClick={() => st.select({ type: "table", id: t.id })} onDoubleClick={() => st.openDetail(t.id)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100"
              >
                <span className="h-3 w-3 rounded-sm" style={{ background: t.color }} />
                <span className="mono truncate">{t.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    );
  }

  const pages = res ? Math.max(1, Math.ceil(res.total / res.pageSize)) : 1;
  const from = res ? res.page * res.pageSize + 1 : 1;

  return (
    <aside aria-label="Properties panel" className={`flex ${WIDTH} shrink-0 flex-col border-l border-slate-200 bg-white`}>
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2">
        <h2 className="text-sm font-bold">Values</h2>
        {close}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-3 py-2" style={{ boxShadow: `inset 4px 0 0 ${table.color}` }}>
        <span className="mono min-w-0 truncate text-sm font-semibold">{table.name}</span>
        {res && <span className="shrink-0 text-xs text-slate-500">{res.total} {res.total === 1 ? "row" : "rows"}</span>}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <IconButton onClick={reload} disabled={loading} title="Reload the rows" aria-label="Reload the rows">↻</IconButton>
          <Button size="sm" onClick={() => st.openDetail(table.id)} title="Open the full view (or double-click the table)">⤢ Open</Button>
          <Button size="sm" variant="primary" onClick={() => setFormOpen(true)} disabled={!res}>＋ Add row</Button>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 px-3 py-1 text-xs text-slate-600">
        <label className="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={swap} onChange={(e) => toggleSwap(e.target.checked)} />
          Swap rows and columns
        </label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Show column names with spaces instead of underscores and hyphens (customer_type → customer type)">
          <input type="checkbox" checked={friendly} onChange={(e) => toggleFriendly(e.target.checked)} />
          Friendly names
        </label>
      </div>

      <div className={`scroll-thin min-h-0 flex-1 overflow-auto ${loading ? "opacity-60" : ""}`}>
        {error ? (
          <p className="m-3 rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">{error}</p>
        ) : !res ? (
          <p className="m-3 animate-pulse text-xs text-slate-400">Loading…</p>
        ) : (
          <>
            {swap
              ? <TransposedGrid columns={res.columns} rows={res.rows} firstRowNo={from} label={label} />
              : <ResultGrid columns={res.columns} rows={res.rows} firstRowNo={from} label={label} />}
            {res.rows.length === 0 && <p className="px-3 py-3 text-xs italic text-slate-400">No rows yet.</p>}
          </>
        )}
      </div>

      {res && res.total > res.pageSize && (
        <div className="flex shrink-0 items-center gap-1 border-t border-slate-200 px-3 py-1 text-xs text-slate-600">
          <span>{from}–{res.page * res.pageSize + res.rows.length} of {res.total}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <Button size="sm" variant="ghost" disabled={res.page === 0} onClick={() => setPage(0)} aria-label="First page" title="First page">«</Button>
            <Button size="sm" variant="ghost" disabled={res.page === 0} onClick={() => setPage(res.page - 1)} aria-label="Previous page" title="Previous page">‹</Button>
            <span className="px-1">{res.page + 1} / {pages}</span>
            <Button size="sm" variant="ghost" disabled={res.page >= pages - 1} onClick={() => setPage(res.page + 1)} aria-label="Next page" title="Next page">›</Button>
            <Button size="sm" variant="ghost" disabled={res.page >= pages - 1} onClick={() => setPage(pages - 1)} aria-label="Last page" title="Last page">»</Button>
          </div>
        </div>
      )}

      {formOpen && res && (
        <SimRowFormModal table={table} simColumns={res.columns} onClose={() => setFormOpen(false)} onAdded={() => setPage(Number.MAX_SAFE_INTEGER)} />
      )}
    </aside>
  );
}
