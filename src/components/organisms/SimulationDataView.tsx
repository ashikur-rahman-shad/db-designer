"use client";
import { useEffect, useState } from "react";
import { allColumns } from "@/domain/model";
import { fetchRows } from "@/lib/simulationApi";
import type { PageResult } from "@/lib/simulationTypes";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { IconButton } from "../atoms/IconButton";
import { CellView } from "./SimGrid";
import { SimRowFormModal } from "./SimRowFormModal";

const PAGE_SIZES = [25, 50, 100, 200];
const SIZE_KEY = "dbd.simPageSize";

/**
 * The rows of a table in the simulation database, page by page — what opening a table shows while the simulation is on
 * (it takes the table view's place over the canvas, so turning the simulation off shows that table's table view
 * instead). "Add row" opens the entry form.
 */
export function SimulationDataView() {
  const id = useEditor((s) => s.detailTableId);
  const table = useEditor((s) => s.data.tables.find((t) => t.id === s.detailTableId));
  const dataRev = useEditor((s) => s.simulation.dataRev);
  const starting = useEditor((s) => s.simulation.status === "starting");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(() => {
    try { const n = Number(localStorage.getItem(SIZE_KEY)); return PAGE_SIZES.includes(n) ? n : 50; } catch { return 50; }
  });
  const [res, setRes] = useState<PageResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const name = table?.name;

  // Another table: back to its first page.
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (id !== shownFor) { setShownFor(id); setPage(0); setRes(null); setError(null); setFormOpen(false); }

  useEffect(() => {
    if (!name || starting) return;
    let live = true;
    setLoading(true);
    fetchRows(name, page, size)
      .then((r) => {
        if (!live) return;
        setRes(r);
        setError(null);
        if (r.page !== page) setPage(r.page); // the server clamps past-the-end pages
      })
      .catch((e) => { if (live) { setRes(null); setError((e as Error).message); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [name, page, size, dataRev, reload, starting]);

  // Escape closes the view, unless a dialog (the entry form) or a text field has the focus.
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[role=dialog]")) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      useEditor.getState().openDetail(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id]);

  if (!table) return null;
  const close = () => useEditor.getState().openDetail(null);
  const designCols = new Map(allColumns(table).map((c) => [c.name, c]));
  const pages = res ? Math.max(1, Math.ceil(res.total / res.pageSize)) : 1;
  const from = res && res.total ? res.page * res.pageSize + 1 : 0;
  const to = res ? res.page * res.pageSize + res.rows.length : 0;

  return (
    <section aria-label={`Simulation data of ${table.name}`} className="absolute inset-0 z-20 flex flex-col bg-slate-50">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-white px-4 py-2" style={{ boxShadow: `inset 4px 0 0 ${table.color}` }}>
        <h2 className="mono text-base font-semibold">{table.name}</h2>
        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">Simulation data</span>
        {res && <span className="text-xs text-slate-500">{res.total} {res.total === 1 ? "row" : "rows"}</span>}
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setReload((n) => n + 1)} disabled={loading} title="Reload the rows">↻ Refresh</Button>
          <Button size="sm" variant="primary" onClick={() => setFormOpen(true)} disabled={!res} title="Insert a row through a form">＋ Add row</Button>
          <IconButton onClick={close} title="Close (Esc)" aria-label="Close">✕</IconButton>
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-auto p-4">
        {starting ? (
          <p className="animate-pulse text-sm text-slate-500">Preparing the simulation database…</p>
        ) : error ? (
          <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : !res ? (
          <p className="animate-pulse text-sm text-slate-400">Loading…</p>
        ) : (
          <div className={`inline-block min-w-full overflow-hidden rounded-md bg-white shadow-sm ring-1 ring-slate-200 ${loading ? "opacity-60" : ""}`}>
            <table className="mono w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="border-b border-r border-slate-200 bg-slate-100 px-2 py-1.5 text-right font-normal text-slate-400">#</th>
                  {res.columns.map((c) => {
                    const dc = designCols.get(c);
                    return (
                      <th key={c} className="border-b border-r border-slate-200 bg-slate-100 px-2 py-1.5 align-bottom last:border-r-0" title={dc?.description || undefined}>
                        <div className="font-semibold text-slate-800">
                          {dc?.primaryKey && <span className="mr-1 text-amber-600">PK</span>}{c}
                        </div>
                        {dc && <div className="text-[10px] font-normal text-slate-400">{dc.dataType}</div>}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {res.rows.map((r, i) => (
                  <tr key={from + i} className="odd:bg-white even:bg-slate-50/60 hover:bg-blue-50">
                    <td className="border-b border-r border-slate-100 px-2 py-1 text-right text-slate-400">{from + i}</td>
                    {r.map((v, j) => <td key={j} className="border-b border-r border-slate-100 px-2 py-1 align-top last:border-r-0"><CellView v={v} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {res.rows.length === 0 && (
              <p className="px-3 py-4 text-sm italic text-slate-400">No rows yet. <button type="button" className="text-blue-600 not-italic hover:underline" onClick={() => setFormOpen(true)}>Add one</button>.</p>
            )}
          </div>
        )}
      </div>

      {res && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-4 py-1.5 text-xs text-slate-600">
          <span>{res.total ? `Rows ${from}–${to} of ${res.total}` : "No rows"}</span>
          <label className="ml-4 flex items-center gap-1">
            Per page
            <select
              value={size}
              onChange={(e) => {
                const n = Number(e.target.value);
                setSize(n);
                setPage(Math.floor((res.page * res.pageSize) / n)); // keep the first visible row in view
                try { localStorage.setItem(SIZE_KEY, String(n)); } catch { /* ignore */ }
              }}
              className="rounded border border-slate-300 px-1 py-0.5"
            >{PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" disabled={res.page === 0} onClick={() => setPage(0)} aria-label="First page" title="First page">«</Button>
            <Button size="sm" variant="ghost" disabled={res.page === 0} onClick={() => setPage(res.page - 1)} aria-label="Previous page" title="Previous page">‹</Button>
            <span className="px-1">Page {res.page + 1} of {pages}</span>
            <Button size="sm" variant="ghost" disabled={res.page >= pages - 1} onClick={() => setPage(res.page + 1)} aria-label="Next page" title="Next page">›</Button>
            <Button size="sm" variant="ghost" disabled={res.page >= pages - 1} onClick={() => setPage(pages - 1)} aria-label="Last page" title="Last page">»</Button>
          </div>
        </div>
      )}

      {formOpen && res && (
        <SimRowFormModal
          table={table}
          simColumns={res.columns}
          onClose={() => setFormOpen(false)}
          // Show the new row: it is the last one (rowid order), on the last page.
          onAdded={() => setPage(Number.MAX_SAFE_INTEGER)}
        />
      )}
    </section>
  );
}
