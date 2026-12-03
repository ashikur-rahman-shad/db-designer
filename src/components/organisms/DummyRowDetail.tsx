"use client";
import { useEffect, useRef, useState } from "react";
import { allColumns, dummyRowBefore, findColumn, relationshipFor } from "@/domain/model";
import type { Column } from "@/domain/types";
import { nameLabel, useFriendlyNames } from "@/lib/friendlyNames";
import { useEditor } from "@/store/editorStore";
import { ActionBadge } from "../atoms/ActionBadge";
import { ColumnName } from "../atoms/ColumnName";
import { IconButton } from "../atoms/IconButton";
import { stepLabel } from "./ScenarioBlockTable";

const WIDTH_KEY = "dbd.rowPreviewWidth";
const MIN_W = 240;
const MAX_W = 720;
const DEFAULT_W = 360;
const clampW = (w: number) => Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));

/**
 * Preview width, remembered in this browser (storage failures are ignored). Read on mount: the preview only ever
 * appears after a click, so there is no server render to match.
 */
function usePreviewWidth() {
  const [width, setWidth] = useState(() => {
    try { return clampW(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT_W); } catch { return DEFAULT_W; }
  });
  const save = (w: number) => { try { localStorage.setItem(WIDTH_KEY, String(w)); } catch { /* ignore */ } };
  return [width, setWidth, save] as const;
}

const NULL = <span className="italic text-slate-300">NULL</span>;

/** Hover text of a column name: the real name when it is shown differently, its description, then its allowed values. */
const columnTip = (c: Column, shown: string) =>
  [shown !== c.name && c.name, c.description.trim() || "No description.", c.enumValues.trim() && `Allowed values: ${c.enumValues.trim()}`]
    .filter(Boolean).join("\n\n");

/**
 * One dummy row as column → value pairs, in a resizable panel beside the Scenarios panel (it pushes the canvas aside)
 * (opened by clicking a step; clicking it again, ✕ or Esc closes it). NULLs are hidden
 * unless asked for. An update also shows the record before it (replayed from the table's earlier rows) next to the
 * values after it, and can be narrowed to the changed columns; a delete shows the record it removes.
 */
export function DummyRowDetail({ tableId, rowId, onClose }: { tableId: string; rowId: string; onClose: () => void }) {
  const data = useEditor((s) => s.data);
  const table = data.tables.find((t) => t.id === tableId);
  const row = table?.dummyRows.find((r) => r.id === rowId);
  const [showNulls, setShowNulls] = useState(false);
  // Column names with spaces instead of underscores: the same preference the simulation's rows use.
  const [friendly, setFriendly] = useFriendlyNames();
  const label = nameLabel(friendly);
  const [changesOnly, setChangesOnly] = useState(false);
  const [width, setWidth, saveWidth] = usePreviewWidth();
  const drag = useRef<{ x: number; w: number } | null>(null);

  useEffect(() => {
    // Escape closes it, unless a dialog is open (Escape belongs to the dialog then).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[role=dialog]")) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  useEffect(() => { if (!row) onClose(); }, [row, onClose]);
  if (!table || !row) return null;

  const cols = allColumns(table);
  // Key tags shown beside the column names, as on the canvas: FK (a relationship starts at the column) and
  // CK (part of a composite unique key, i.e. a unique index on several columns).
  const fkTip = (colId: string) => {
    const rel = relationshipFor(data, table.id, colId);
    if (!rel) return null;
    const to = data.tables.find((t) => t.id === rel.toTableId);
    return `Foreign key → ${to?.name ?? "?"}.${findColumn(to, rel.toColumnId)?.name ?? "?"}`;
  };
  const ckTip = (colId: string) => {
    const keys = (table.indexes ?? []).filter((ix) => ix.unique && ix.columnIds.length > 1 && ix.columnIds.includes(colId));
    if (!keys.length) return null;
    const names = (ix: (typeof keys)[number]) => ix.columnIds.map((id) => findColumn(table, id)?.name ?? "?").join(", ");
    return `Composite unique key: ${keys.map((ix) => `(${names(ix)})`).join("; ")}`;
  };
  const before = row.action === "create" ? null : dummyRowBefore(table, row);
  const isUpdate = row.action === "update";
  const isDelete = row.action === "delete";
  // Update: after = before + the columns it sets. Delete: the record it removes (or what the row itself says).
  const after = isUpdate ? { ...(before ?? {}), ...row.values } : isDelete ? null : row.values;
  const shownState = isDelete ? (before ?? row.values) : after!;
  const changed = (id: string) => (isUpdate ? (before ? (before[id] ?? undefined) !== (after![id] ?? undefined) : row.values[id] !== undefined) : false);

  const list = cols.filter((c) => {
    if (isUpdate && changesOnly) return changed(c.id);
    if (showNulls) return true;
    return isUpdate ? (before?.[c.id] ?? after![c.id]) !== undefined : shownState[c.id] !== undefined;
  });
  const hidden = cols.length - list.length;

  return (
    <aside
      aria-label={`Dummy row ${stepLabel(row)} of ${table.name}`}
      style={{ width }}
      className="relative flex shrink-0 flex-col border-r border-slate-200 bg-white"
    >
      <div className="flex shrink-0 items-start gap-2 border-b border-slate-200 px-3 py-2" style={{ boxShadow: `inset 4px 0 0 ${table.color}` }}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="mono text-sm font-semibold">{table.name}</span>
            <span className="mono text-xs text-violet-700">{stepLabel(row)}</span>
            <ActionBadge action={row.action} />
          </div>
          {row.name && <div className="mt-0.5 break-words text-sm font-semibold text-slate-800">{row.name}</div>}
          {row.description && <p className="whitespace-pre-wrap break-words text-xs text-slate-600">{row.description}</p>}
          {!isUpdate && !isDelete ? null : (
            <div className="mt-1 text-xs">
              <span className="font-semibold text-slate-500">where </span>
              {row.where.trim() ? <code className="mono break-words text-slate-800">{row.where}</code> : <span className="italic text-amber-600">none</span>}
            </div>
          )}
        </div>
        <IconButton onClick={onClose} title="Close (Esc)" aria-label="Close">✕</IconButton>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 px-3 py-1.5 text-xs text-slate-600">
        <label className={`flex cursor-pointer items-center gap-1.5 ${isUpdate && changesOnly ? "opacity-40" : ""}`}>
          <input type="checkbox" checked={showNulls} disabled={isUpdate && changesOnly} onChange={(e) => setShowNulls(e.target.checked)} />
          Show NULL values
        </label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Show column names with spaces instead of underscores and hyphens (customer_type → customer type). The real name stays in the tooltip.">
          <input type="checkbox" checked={friendly} onChange={(e) => setFriendly(e.target.checked)} />
          Friendly names
        </label>
        {isUpdate && (
          <button
            type="button" aria-pressed={changesOnly} onClick={() => setChangesOnly((v) => !v)}
            className={`rounded-md border px-2 py-0.5 font-semibold ${changesOnly ? "border-amber-400 bg-amber-100 text-amber-900" : "border-slate-300 hover:bg-slate-100"}`}
          >Changes only</button>
        )}
        {hidden > 0 && <span className="ml-auto text-slate-400">{hidden} hidden</span>}
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {isUpdate && !before && (
          <p className="mb-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
            The earlier state of this record isn&apos;t in the dummy data (no earlier row of {table.name} matches the where
            {row.where.trim() ? "" : " / primary key"}), so only the values it sets are known.
          </p>
        )}
        {isDelete && (
          <p className="mb-2 text-xs text-slate-500">
            {before ? "The record this removes:" : "The earlier state of this record isn't in the dummy data; the values typed on the row:"}
          </p>
        )}
        {list.length === 0 ? (
          <p className="text-xs italic text-slate-400">{isUpdate && changesOnly ? "Nothing changes." : "Every value is NULL."}</p>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            {isUpdate && (
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="py-1 pr-2 font-semibold">Column</th>
                  {before && <th className="py-1 pr-2 font-semibold">Before</th>}
                  <th className="py-1 font-semibold">{before ? "After" : "Set to"}</th>
                </tr>
              </thead>
            )}
            <tbody>
              {list.map((c) => {
                const ch = changed(c.id);
                const fk = fkTip(c.id), ck = ckTip(c.id);
                const v = (x: Record<string, string> | null) => (x?.[c.id] === undefined ? NULL : <span className="break-all">{x[c.id]}</span>);
                return (
                  <tr key={c.id} className={`border-t border-slate-100 align-top ${ch ? "bg-amber-50" : ""}`}>
                    <th scope="row" className="w-2/5 cursor-help py-1 pr-2 font-normal" title={columnTip(c, label(c.name))}>
                      <div className="mono font-semibold text-slate-800">
                        {c.primaryKey && <span className="mr-1 text-amber-600" title="Primary key">PK</span>}
                        {fk && <span className="mr-1 text-blue-600" title={fk}>FK</span>}
                        <ColumnName name={label(c.name)} />
                        {ck && <span className="ml-1 rounded bg-slate-200 px-1 align-[1px] text-[9px] font-bold text-slate-600" title={ck}>CK</span>}
                      </div>
                      <div className="mono text-[10px] text-slate-400">{c.dataType}</div>
                    </th>
                    {isUpdate ? (
                      <>
                        {before && <td className={`mono py-1 pr-2 ${ch ? "text-slate-400 line-through decoration-slate-300" : "text-slate-700"}`}>{v(before)}</td>}
                        <td className={`mono py-1 ${ch ? "font-semibold text-amber-900" : "text-slate-700"}`}>
                          {before || row.values[c.id] !== undefined ? v(after) : <span className="text-slate-300">unchanged</span>}
                        </td>
                      </>
                    ) : (
                      <td className={`mono py-1 ${isDelete ? "text-red-800" : "text-slate-800"}`}>{v(shownState)}</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {/* Resize handle: drag the right edge (double-click resets). */}
      <div
        role="separator" aria-orientation="vertical" aria-label="Resize row preview" aria-valuenow={width} aria-valuemin={MIN_W} aria-valuemax={MAX_W}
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
