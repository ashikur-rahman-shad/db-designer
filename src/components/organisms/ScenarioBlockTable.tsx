"use client";
import { allColumns, type ScenarioBlock } from "@/domain/model";
import type { DummyRow } from "@/domain/types";
import { ActionBadge } from "../atoms/ActionBadge";
import { ColumnName } from "../atoms/ColumnName";
import { DATA_TH, META_LAST, META_TD, META_TH } from "./dummyStyles";

export const stepLabel = (r: DummyRow) => `T${r.txNo}.${r.subTxNo ?? "?"}`;

/** "T1.1" or "T1.1 – T2.3": the steps a block covers. */
export const blockRange = (b: ScenarioBlock) => {
  const first = b.rows[0], last = b.rows.at(-1)!;
  return first === last ? stepLabel(first) : `${stepLabel(first)} – ${stepLabel(last)}`;
};

/** Compact cell padding (the header cells override the padding of the shared header styles). */
const PAD = "px-1.5 py-0.5";
const TH_PAD = "!px-1.5 !py-0.5";

/**
 * One block of a scenario (consecutive steps in one table) as a compact, read-only grid for the Scenarios panel:
 * Tx, Sub, Action and Step (bookkeeping, violet), then the table's columns, one line per value. Rows are clickable
 * (`focusRowId` marks the focused one) and double-clickable. An update row shows only the columns it sets.
 */
export function ScenarioBlockTable({
  block, dup, focusRowId, onRowClick, onRowDoubleClick, metaOnly = false, label = (c) => c,
}: {
  block: ScenarioBlock;
  /** Rows whose (transaction, sub-transaction) pair is used twice. */
  dup: Set<string>;
  focusRowId: string | null;
  onRowClick: (row: DummyRow) => void;
  onRowDoubleClick?: (row: DummyRow) => void;
  /** Show only Tx, Sub, Action and Step (the values are in the row preview). */
  metaOnly?: boolean;
  /** How a column name is shown ("friendly names"); the real name is the tooltip when it differs. */
  label?: (name: string) => string;
}) {
  const cols = metaOnly ? [] : allColumns(block.table);
  return (
    <table className={`border-collapse text-left text-[11px] leading-tight ${metaOnly ? "w-full" : ""}`}>
      <thead>
        <tr>
          <th className={`${META_TH} ${TH_PAD}`} title="Transaction no">Tx</th>
          <th className={`${META_TH} ${TH_PAD}`} title="Sub-transaction no: the order inside the transaction">Sub</th>
          <th className={`${META_TH} ${TH_PAD}`} title="What the row does to the table (update / delete: which row)">Action</th>
          <th className={`${META_TH} ${metaOnly ? "" : META_LAST} ${TH_PAD}`}>Step</th>
          {cols.map((c) => (
            <th key={c.id} className={`${DATA_TH} last:border-r-0 ${TH_PAD}`} title={label(c.name) === c.name ? c.dataType : `${c.name} · ${c.dataType}`}>
              <div className="mono font-semibold text-slate-800">
                {c.primaryKey && <span className="mr-1 text-amber-600">PK</span>}
                <ColumnName name={label(c.name)} />
              </div>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {block.rows.map((r, k) => {
          // A thicker line where a new transaction starts inside the block.
          const newTx = k > 0 && block.rows[k - 1].txNo !== r.txNo;
          const focused = r.id === focusRowId;
          const isDup = dup.has(r.id);
          return (
            <tr
              key={r.id}
              onClick={() => onRowClick(r)}
              onDoubleClick={onRowDoubleClick && (() => onRowDoubleClick(r))}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick(r); } }}
              tabIndex={0}
              aria-selected={focused}
              title={metaOnly
                ? (focused ? "Click to hide its values and remove the highlight" : "Click to show its values beside the panel and highlight its table")
                : `${focused ? "Click to remove the highlight" : "Click to highlight this row's table on the canvas"} · double-click for its values`}
              className={[
                newTx ? "border-t-2 border-t-violet-300" : "",
                isDup ? "bg-red-50" : "",
                "cursor-pointer hover:brightness-95 focus:outline-none focus-visible:outline-2 focus-visible:outline-amber-500",
                focused ? "outline outline-2 -outline-offset-2 outline-amber-500 [&>td]:!bg-amber-100" : "",
              ].join(" ")}
            >
              <td className={`${META_TD} mono ${PAD} align-top font-semibold`}>{r.txNo}</td>
              <td className={`${META_TD} mono ${PAD} align-top font-semibold`} title={isDup ? "Another row has the same transaction / sub-transaction no" : undefined}>
                {r.subTxNo ?? <span className="text-amber-600">?</span>}
              </td>
              <td className={`${META_TD} ${PAD} align-top`}>
                <ActionBadge action={r.action} />
                {r.action !== "create" && (
                  <div className={`mono max-w-32 truncate ${r.where.trim() ? "text-violet-900/70" : "italic text-amber-600"}`} title={r.where || undefined}>
                    {r.where.trim() || "no where"}
                  </div>
                )}
              </td>
              <td className={`${META_TD} ${metaOnly ? "" : `${META_LAST} max-w-48`} min-w-28 ${PAD} align-top`}>
                {r.name || r.description ? (
                  <>
                    {r.name && <div className="break-words font-semibold">{r.name}</div>}
                    {r.description && (
                      <div className="line-clamp-2 whitespace-pre-wrap break-words text-violet-900/70" title={r.description}>{r.description}</div>
                    )}
                  </>
                ) : <span className="text-violet-300">—</span>}
              </td>
              {cols.map((c) => {
                const v = r.values[c.id];
                return (
                  <td key={c.id} className={`mono max-w-40 border-b border-r border-slate-200 ${PAD} align-top last:border-r-0`}>
                    {/* Long values (JSON payloads, ...) are cut to one line; the full text is in the tooltip. */}
                    {v === undefined
                      ? <span className="text-slate-300" title={r.action === "update" ? "Not changed by this update" : undefined}>{r.action === "create" ? "NULL" : r.action === "update" ? "·" : "—"}</span>
                      : <div className="truncate" title={v.length > 24 ? v : undefined}>{v}</div>}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
