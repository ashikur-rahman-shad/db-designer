"use client";
import type { Cell } from "@/lib/simulationTypes";
import { ColumnName } from "../atoms/ColumnName";

/** Re-exported for the grids and their callers; it lives in `lib/friendlyNames` with the shared preference. */
export { friendlyName } from "@/lib/friendlyNames";

/** A cell whose text wraps onto several lines (kept line breaks; very long words break anywhere). */
export function WrapCell({ v }: { v: Cell }) {
  if (v === null) return <span className="italic text-slate-300">NULL</span>;
  return <span className="block whitespace-pre-wrap [overflow-wrap:anywhere]">{String(v)}</span>;
}

/** A result cell: NULL in grey italics, long text cut (full text in the tooltip). */
export function CellView({ v }: { v: Cell }) {
  if (v === null) return <span className="italic text-slate-300">NULL</span>;
  const text = String(v);
  return <span className={`block max-w-72 truncate ${typeof v === "number" ? "text-right" : ""}`} title={text.length > 30 ? text : undefined}>{text}</span>;
}

/** Rows as a compact grid (sticky header, row numbers from `firstRowNo`). */
export function ResultGrid({ columns, rows, firstRowNo = 1, label = (c) => c }: { columns: string[]; rows: Cell[][]; firstRowNo?: number; /** How a column name is shown (the real name is the tooltip when it differs). */ label?: (name: string) => string }) {
  return (
    <table className="mono w-max min-w-full border-collapse text-left text-[11px] leading-tight">
      <thead className="sticky top-0 z-10">
        <tr>
          <th className="border-b border-r border-slate-200 bg-slate-100 px-1.5 py-1 text-right font-normal text-slate-400">#</th>
          {columns.map((c, i) => <th key={i} title={label(c) !== c ? c : undefined} className="border-b border-r border-slate-200 bg-slate-100 px-1.5 py-1 font-semibold text-slate-700 last:border-r-0"><ColumnName name={label(c)} /></th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="odd:bg-white even:bg-slate-50/60 hover:bg-blue-50">
            <td className="border-b border-r border-slate-100 px-1.5 py-0.5 text-right text-slate-400">{firstRowNo + i}</td>
            {r.map((v, j) => <td key={j} className="border-b border-r border-slate-100 px-1.5 py-0.5 align-top last:border-r-0"><CellView v={v} /></td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The same rows, swapped: each column is a line (its name in a sticky first column) and each row is a column, headed
 * by its row number. Easier to read in a narrow panel.
 */
export function TransposedGrid({ columns, rows, firstRowNo = 1, label = (c) => c }: { columns: string[]; rows: Cell[][]; firstRowNo?: number; /** How a column name is shown (the real name is the tooltip when it differs). */ label?: (name: string) => string }) {
  return (
    <table className="mono w-max min-w-full border-collapse text-left text-[11px] leading-tight">
      <thead className="sticky top-0 z-20">
        <tr>
          <th className="sticky left-0 z-10 border-b border-r border-slate-300 bg-slate-200 px-1.5 py-1 font-normal text-slate-500">column</th>
          {rows.map((_, i) => <th key={i} className="border-b border-r border-slate-200 bg-slate-100 px-1.5 py-1 text-left font-normal text-slate-400 last:border-r-0">#{firstRowNo + i}</th>)}
        </tr>
      </thead>
      <tbody>
        {columns.map((c, j) => (
          <tr key={j} className="group odd:bg-white even:bg-slate-50 hover:bg-blue-50">
            {/* Long names wrap at their separators; values wrap too (each value column stays readable, not too wide).
                The names get their own, darker shade (opaque: the values scroll underneath this sticky column). */}
            <th scope="row" className="sticky left-0 border-b border-r border-slate-300 bg-slate-100 px-1.5 py-1 align-top font-semibold text-slate-700 group-even:bg-[var(--zebra)] group-hover:bg-blue-100">
              <ColumnName name={label(c)} className="block max-w-36" />
            </th>
            {rows.map((r, i) => <td key={i} className="border-b border-r border-slate-100 px-1.5 py-1 align-top last:border-r-0"><div className="min-w-12 max-w-56"><WrapCell v={r[j]} /></div></td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
