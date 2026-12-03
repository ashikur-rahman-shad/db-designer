"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { allColumns, findColumn, relationshipFor } from "@/domain/model";
import type { Column, TableModel } from "@/domain/types";
import { insertSimRow, runSql } from "@/lib/simulationApi";
import { qi } from "@/lib/sql/sqlite";
import { useEditor } from "@/store/editorStore";
import { ColumnName } from "../atoms/ColumnName";
import { Button } from "../atoms/Button";
import { Modal } from "../molecules/Modal";

/** What the database fills in when a field is left empty. */
function emptyMeans(table: TableModel, c: Column): string {
  const pks = allColumns(table).filter((x) => x.primaryKey);
  if (c.autoIncrement && pks.length === 1 && c.primaryKey) return "auto";
  if (c.defaultValue.trim()) return `default ${c.defaultValue.trim()}`;
  return "NULL";
}

/**
 * Form to insert one row into a simulation table (over the data view). An empty field is left out of the INSERT, so
 * the column gets its default (or NULL, or the next id); "NULL" sends an explicit NULL. Enum columns offer their values,
 * foreign keys suggest the parent table's keys. The database's own constraints decide what is accepted.
 */
export function SimRowFormModal({ table, simColumns, onClose, onAdded }: {
  table: TableModel;
  /** Column names that exist in the simulation table. */
  simColumns: string[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const data = useEditor((s) => s.data);
  const cols = useMemo(() => allColumns(table).filter((c) => simColumns.includes(c.name)), [table, simColumns]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [nulls, setNulls] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);
  const first = useRef<HTMLDivElement>(null);
  // Existing parent keys, offered as suggestions for foreign-key columns.
  const [suggest, setSuggest] = useState<Record<string, string[]>>({});

  useEffect(() => {
    let live = true;
    for (const c of cols) {
      const rel = relationshipFor(data, table.id, c.id);
      const to = rel && data.tables.find((t) => t.id === rel.toTableId);
      const toCol = rel && findColumn(to, rel.toColumnId);
      if (!to || !toCol) continue;
      runSql(`SELECT DISTINCT ${qi(toCol.name)} FROM ${qi(to.name)} WHERE ${qi(toCol.name)} IS NOT NULL ORDER BY 1 LIMIT 200`)
        .then((r) => {
          const rows = r.results[0]?.rows;
          if (live && rows) setSuggest((s) => ({ ...s, [c.id]: rows.map((x) => String(x[0])) }));
        })
        .catch(() => { /* no suggestions */ });
    }
    return () => { live = false; };
    // Once per opened form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { first.current?.querySelector<HTMLElement>("input, select")?.focus(); }, [added]);

  const submit = async (again: boolean) => {
    const out: Record<string, string | null> = {};
    for (const c of cols) {
      if (nulls.includes(c.id)) out[c.name] = null;
      else if ((values[c.id] ?? "") !== "") out[c.name] = values[c.id];
    }
    setBusy(true);
    setError(null);
    try {
      await insertSimRow(table.name, out);
      onAdded();
      if (again) { setValues({}); setNulls([]); setAdded((n) => n + 1); } else onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Add a row to ${table.name}`}
      onClose={onClose}
      width="max-w-xl"
      headerExtra={added > 0 ? <span className="text-xs text-emerald-700">{added} added</span> : undefined}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit(true)} disabled={busy} title="Insert, then clear the form for the next row">Add &amp; next</Button>
          <Button variant="primary" onClick={() => void submit(false)} disabled={busy}>{busy ? "Adding…" : "Add row"}</Button>
        </>
      }
    >
      <form
        onSubmit={(e) => { e.preventDefault(); void submit(false); }}
        className="space-y-2.5"
      >
        <div ref={first} className="space-y-2.5">
          {cols.map((c) => {
            const isNull = nulls.includes(c.id);
            const rel = relationshipFor(data, table.id, c.id);
            const to = rel && data.tables.find((t) => t.id === rel.toTableId);
            const enumVals = c.enumValues.split(",").map((v) => v.trim()).filter(Boolean);
            const id = `simf-${c.id}`;
            const set = (v: string) => setValues((s) => ({ ...s, [c.id]: v }));
            return (
              <div key={c.id}>
                <div className="mb-0.5 flex items-baseline gap-1.5 text-xs">
                  <label htmlFor={id} className="mono font-semibold text-slate-800"><ColumnName name={c.name} /></label>
                  <span className="mono text-[10px] text-slate-400">{c.dataType}</span>
                  {c.primaryKey && <span className="text-[10px] font-bold text-amber-600">PK</span>}
                  {rel && <span className="text-[10px] font-bold text-blue-600" title={`References ${to?.name}.${findColumn(to, rel.toColumnId)?.name}`}>FK → {to?.name}</span>}
                  {c.notNull && !c.primaryKey && <span className="text-[10px] font-bold text-slate-500" title="Not null">NN</span>}
                  <label className="ml-auto flex cursor-pointer items-center gap-1 text-[11px] text-slate-500" title="Insert an explicit NULL">
                    <input type="checkbox" checked={isNull} onChange={(e) => setNulls((n) => (e.target.checked ? [...n, c.id] : n.filter((x) => x !== c.id)))} />
                    NULL
                  </label>
                </div>
                {enumVals.length ? (
                  <select
                    id={id} value={values[c.id] ?? ""} disabled={isNull} onChange={(e) => set(e.target.value)}
                    className="mono w-full rounded-md border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="">({emptyMeans(table, c)})</option>
                    {enumVals.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                ) : (
                  <>
                    <input
                      id={id} value={isNull ? "" : (values[c.id] ?? "")} disabled={isNull} onChange={(e) => set(e.target.value)}
                      placeholder={isNull ? "NULL" : emptyMeans(table, c)}
                      list={suggest[c.id]?.length ? `${id}-list` : undefined}
                      autoComplete="off"
                      className="mono w-full rounded-md border border-slate-300 px-2 py-1 text-sm placeholder:italic placeholder:text-slate-300 disabled:bg-slate-100"
                    />
                    {suggest[c.id]?.length ? <datalist id={`${id}-list`}>{suggest[c.id].map((v) => <option key={v} value={v} />)}</datalist> : null}
                  </>
                )}
                {c.description.trim() && <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400" title={c.description}>{c.description}</p>}
              </div>
            );
          })}
          {cols.length === 0 && <p className="text-sm italic text-slate-400">This table has no columns in the simulation database.</p>}
        </div>
        {/* Enter in a field submits. */}
        <button type="submit" hidden />
        {error && <p className="rounded bg-red-50 px-2 py-1.5 text-xs text-red-700"><span className="font-semibold">Not added: </span><span className="mono">{error}</span></p>}
      </form>
    </Modal>
  );
}
