"use client";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { allColumns, duplicateTxRowIds, parseWhere, relationshipFor, findColumn } from "@/domain/model";
import { DUMMY_ACTIONS, type DummyAction, type DummyRow, type TableModel } from "@/domain/types";
import { useEditor, useReadOnly } from "@/store/editorStore";
import { ColumnName } from "../atoms/ColumnName";
import { Button } from "../atoms/Button";
import { IconButton } from "../atoms/IconButton";
import { DATA_TH, META_LAST, META_TD, META_TH } from "./dummyStyles";

/** "" → null, otherwise a whole non-negative number (other input is ignored by returning undefined). */
const parseNo = (v: string): number | null | undefined => {
  const t = v.trim();
  if (t === "") return null;
  return /^\d+$/.test(t) ? Number(t) : undefined;
};

const cell = "border-b border-r border-slate-200 p-0 align-top";
const input = "mono w-full min-w-24 bg-transparent px-2 py-1 text-xs outline-none focus:bg-blue-50 focus:ring-1 focus:ring-inset focus:ring-blue-500";
/** Same cell input for prose (row name / description): proportional font. */
const textInput = input.replace("mono ", "");

/**
 * Spreadsheet-like editor for a table's dummy rows. The transaction no and sub-transaction no are typed by the user
 * (they decide the sequence): a new piece of work gets a new transaction no; rows changed together in one ACID
 * transaction share the transaction no and get increasing sub-transaction nos.
 */
export function DummyDataGrid({ table }: { table: TableModel }) {
  const data = useEditor((s) => s.data);
  const readOnly = useReadOnly();
  const st = useEditor.getState();
  const [byTx, setByTx] = useState(false);
  // Freeze the step columns (Tx no, Sub tx, Action, Step): they stay on the left while the table's columns scroll.
  const [freeze, setFreeze] = useState(true);
  const headRef = useRef<HTMLTableRowElement>(null);
  // Left offsets (px) of the four step columns, measured from their header cells (their widths follow their content).
  const [lefts, setLefts] = useState<number[]>([0, 0, 0, 0]);
  useLayoutEffect(() => {
    const tr = headRef.current;
    if (!freeze || !tr) return;
    const ths = [...tr.children].slice(0, 4) as HTMLElement[];
    const measure = () => {
      let x = 0;
      const next = ths.map((th) => { const at = x; x += th.getBoundingClientRect().width; return at; });
      setLefts((cur) => (cur.every((v, i) => v === next[i]) ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ths.forEach((th) => ro.observe(th));
    return () => ro.disconnect();
  }, [freeze, table.id]);
  /** Sticky placement of step column `i` (header cells sit above the frozen body cells). */
  const frozen = (i: number, head = false): { className: string; style?: CSSProperties } =>
    freeze ? { className: `sticky ${head ? "z-20" : "z-[5]"}`, style: { left: lefts[i] } } : { className: "" };
  const cols = allColumns(table);
  const rows = table.dummyRows ?? [];
  const dup = duplicateTxRowIds(data);
  const maxTx = data.tables.reduce((m, t) => (t.dummyRows ?? []).reduce((mm, r) => Math.max(mm, r.txNo ?? 0), m), 0);
  const shown = byTx
    ? [...rows].sort((a, b) => (a.txNo ?? Infinity) - (b.txNo ?? Infinity) || (a.subTxNo ?? Infinity) - (b.subTxNo ?? Infinity))
    : rows;
  const scenariosOf = (tx: number | null) => (tx === null ? [] : data.scenarios.filter((s) => s.transactionNos.includes(tx)));

  // A foreign-key column suggests the values typed in the referenced column's dummy rows.
  const suggestions = new Map<string, string[]>();
  for (const c of cols) {
    const rel = relationshipFor(data, table.id, c.id);
    if (!rel) continue;
    const ref = data.tables.find((t) => t.id === rel.toTableId);
    const vals = (ref?.dummyRows ?? []).map((r) => r.values[rel.toColumnId]).filter((v): v is string => !!v);
    suggestions.set(c.id, [...new Set(vals)]);
  }

  const setNo = (r: DummyRow, key: "txNo" | "subTxNo", v: string) => {
    const n = parseNo(v);
    if (n !== undefined) st.updateDummyRow(table.id, r.id, { [key]: n });
  };

  return (
    <fieldset disabled={readOnly} className="mx-auto min-w-0 max-w-full space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => st.addDummyRow(table.id)}>+ Row</Button>
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" checked={byTx} onChange={(e) => setByTx(e.target.checked)} />
          Order by transaction no
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-600" title="Keep Tx no, Sub tx, Action and Step on the left while the table's columns scroll sideways">
          <input type="checkbox" checked={freeze} onChange={(e) => setFreeze(e.target.checked)} />
          Freeze step columns
        </label>
        <span className="text-xs text-slate-400">
          Highest transaction no in this design: <b className="mono">{maxTx || "—"}</b>. Same transaction no = one ACID transaction; the sub-transaction no orders its steps.
          An <b>update</b> row holds only the columns it changes; its <b>where</b> (e.g. <code className="mono">id = 100</code>) says which row.
        </span>
      </div>
      {cols.length === 0 ? (
        <p className="text-sm italic text-slate-400">This table has no columns.</p>
      ) : (
        <div className="scroll-thin max-w-full overflow-auto rounded-md bg-white shadow ring-1 ring-slate-300">
          {/* Separate borders (no spacing): with collapsed borders, frozen cells would lose their lines when scrolled. */}
          <table className="border-separate border-spacing-0 text-left text-xs">
            <thead className="sticky top-0 z-10">
              <tr ref={headRef}>
                <th className={`${META_TH} ${frozen(0, true).className}`} style={frozen(0, true).style} title="Transaction no (typed by you)">Tx no</th>
                <th className={`${META_TH} ${frozen(1, true).className}`} style={frozen(1, true).style} title="Sub-transaction no: the step inside an ACID transaction">Sub tx</th>
                <th className={`${META_TH} ${frozen(2, true).className}`} style={frozen(2, true).style} title="What the row does to the table. Update / delete: which row(s), as an SQL condition">
                  Action
                </th>
                <th className={`${META_TH} ${META_LAST} ${frozen(3, true).className}`} style={frozen(3, true).style} title="Name and description of this row's step (shown in scenarios). Not part of the table's data.">
                  <div>Step</div>
                  <div className="font-normal text-violet-500">name · description</div>
                </th>
                {cols.map((c) => (
                  <th key={c.id} className={DATA_TH}>
                    <div className="mono font-semibold text-slate-800">
                      {c.primaryKey && <span className="mr-1 text-amber-600" title="Primary key">PK</span>}
                      {suggestions.has(c.id) && <span className="mr-1 text-blue-600" title="Foreign key">FK</span>}
                      <ColumnName name={c.name} />
                    </div>
                    <div className="mono font-normal text-slate-400">{c.dataType}{c.notNull ? " · not null" : ""}</div>
                  </th>
                ))}
                <th className={`${DATA_TH} font-semibold text-slate-500`}>Scenarios</th>
                <th className="border-b border-slate-300 bg-slate-100" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const bad = dup.has(r.id);
                const sc = scenariosOf(r.txNo);
                return (
                  <tr key={r.id} className={bad ? "bg-red-50" : ""}>
                    {(["txNo", "subTxNo"] as const).map((k, i) => (
                      <td key={k} className={`${META_TD} w-16 p-0 align-top ${r[k] === null ? "!bg-amber-50" : ""} ${frozen(i).className}`} style={frozen(i).style}>
                        <input
                          inputMode="numeric" value={r[k] ?? ""} placeholder={k === "txNo" ? String(maxTx + 1) : "1"}
                          onChange={(e) => setNo(r, k, e.target.value)}
                          aria-label={k === "txNo" ? "Transaction no" : "Sub-transaction no"}
                          title={bad ? "Another row of the design has the same transaction no and sub-transaction no" : undefined}
                          className={`${input} !min-w-14 font-semibold ${bad ? "text-red-700" : ""}`}
                        />
                      </td>
                    ))}
                    <td className={`${META_TD} w-28 p-0 align-top ${frozen(2).className}`} style={frozen(2).style}>
                      <select
                        value={r.action} aria-label="Action"
                        onChange={(e) => st.updateDummyRow(table.id, r.id, { action: e.target.value as DummyAction })}
                        className={`${textInput} !min-w-24 cursor-pointer font-semibold uppercase tracking-wide ${r.action === "create" ? "text-emerald-700" : r.action === "update" ? "text-amber-700" : "text-red-700"}`}
                      >
                        {DUMMY_ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                      </select>
                      {r.action !== "create" && (() => {
                        // Understood: `col = value` terms joined by AND (or, without a where, the primary key in the values).
                        const unread = r.where.trim() !== "" && !parseWhere(table, r.where);
                        return (
                          <input
                            value={r.where} placeholder="id = 100" aria-label="Where"
                            onChange={(e) => st.updateDummyRow(table.id, r.id, { where: e.target.value })}
                            title={!r.where.trim() ? "Which row(s) this changes" : unread ? "Only `column = value` terms joined by AND are understood; the row's earlier state can't be traced" : r.where}
                            className={`${input} !min-w-24 block ${!r.where.trim() ? "!bg-amber-50" : unread ? "text-amber-700" : ""}`}
                          />
                        );
                      })()}
                    </td>
                    <td className={`${META_TD} ${META_LAST} w-64 p-0 align-top ${frozen(3).className}`} style={frozen(3).style}>
                      <input
                        value={r.name} placeholder="Step name" aria-label="Step name"
                        onChange={(e) => st.updateDummyRow(table.id, r.id, { name: e.target.value })}
                        className={`${textInput} !min-w-56 font-semibold placeholder:font-normal placeholder:text-violet-300`}
                      />
                      <textarea
                        value={r.description} placeholder="Description" aria-label="Step description" rows={1}
                        onChange={(e) => st.updateDummyRow(table.id, r.id, { description: e.target.value })}
                        className={`${textInput} !min-w-56 block resize-y !pt-0 text-violet-900/80 placeholder:text-violet-300`}
                      />
                    </td>
                    {cols.map((c) => {
                      const list = suggestions.get(c.id);
                      const listId = list?.length ? `dbd-fk-${table.id}-${c.id}` : undefined;
                      const missing = r.action === "create" && c.notNull && !c.autoIncrement && !c.defaultValue && r.values[c.id] === undefined;
                      return (
                        <td key={c.id} className={`${cell} ${missing ? "bg-amber-50" : ""}`}>
                          <input
                            value={r.values[c.id] ?? ""} placeholder={r.action === "update" ? "unchanged" : r.action === "delete" ? "—" : "NULL"} list={listId}
                            onChange={(e) => st.setDummyValue(table.id, r.id, c.id, e.target.value)}
                            aria-label={c.name} title={missing ? "NOT NULL column without a value" : undefined}
                            className={input}
                          />
                        </td>
                      );
                    })}
                    <td className={`${cell} px-2 text-slate-500`}>
                      {sc.length ? sc.map((s) => <span key={s.id} className="mr-1 rounded bg-emerald-100 px-1 text-emerald-800" title={s.name || s.description}>#{s.number}</span>) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="border-b border-slate-200 px-1">
                      <IconButton onClick={() => st.deleteDummyRow(table.id, r.id)} aria-label="Delete row" className="hover:!bg-red-100 hover:!text-red-600">✕</IconButton>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={cols.length + 6} className="px-3 py-4 text-center italic text-slate-400">No dummy rows yet. Click “+ Row”.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {[...suggestions].filter(([, l]) => l.length).map(([cid, l]) => (
        <datalist key={cid} id={`dbd-fk-${table.id}-${cid}`}>{l.map((v) => <option key={v} value={v} />)}</datalist>
      ))}
      {cols.some((c) => suggestions.has(c.id)) && (
        <p className="text-xs text-slate-400">
          Foreign-key cells suggest the values entered in the referenced table ({cols.filter((c) => suggestions.has(c.id)).map((c) => {
            const rel = relationshipFor(data, table.id, c.id)!;
            const t = data.tables.find((x) => x.id === rel.toTableId);
            return `${c.name} → ${t?.name}.${findColumn(t, rel.toColumnId)?.name}`;
          }).join(", ")}).
        </p>
      )}
    </fieldset>
  );
}
