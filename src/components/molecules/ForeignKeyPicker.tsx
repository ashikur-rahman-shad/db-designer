"use client";
import { useState } from "react";
import { SelectInput } from "../atoms/SelectInput";
import { Field } from "./Field";

export interface FkOption {
  tableId: string;
  tableName: string;
  /** All columns of the table; only primary-key / unique ones can be referenced by a foreign key. */
  columns: { id: string; name: string; pk: boolean; unique: boolean }[];
}

/**
 * Foreign key, step 1: reference table. Step 2: reference column (PK / unique columns of that table).
 * `compact` puts both selects on one line without field labels (inline editing in the table view).
 */
export function ForeignKeyPicker({ value, options, onChange, compact = false }: {
  value: string; // "tableId:columnId" or ""
  options: FkOption[];
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const [pendingTable, setPendingTable] = useState("");
  const [fkTable, fkColumn] = value ? value.split(":") : [pendingTable, ""];
  const refTable = options.find((t) => t.tableId === fkTable);
  const candidates = (refTable?.columns ?? []).filter((col) => col.pk || col.unique || col.id === fkColumn);
  const pickTable = (tableId: string) => {
    setPendingTable(tableId);
    const t = options.find((x) => x.tableId === tableId);
    const only = t?.columns.filter((col) => col.pk || col.unique) ?? [];
    // One possible target (e.g. a single primary key): select it right away.
    onChange(tableId && only.length === 1 ? `${tableId}:${only[0].id}` : "");
  };
  const tableSelect = (
    <SelectInput value={fkTable} onChange={(e) => pickTable(e.target.value)} aria-label="Reference table" className={compact ? "!w-auto !py-0.5 text-xs" : ""}>
      <option value="">{compact ? "— no FK —" : "— none —"}</option>
      {options.map((t) => <option key={t.tableId} value={t.tableId}>{t.tableName}</option>)}
    </SelectInput>
  );
  const columnSelect = fkTable && (
    <SelectInput value={fkColumn ?? ""} onChange={(e) => onChange(e.target.value ? `${fkTable}:${e.target.value}` : "")} aria-label="Reference column" className={compact ? "!w-auto !py-0.5 text-xs" : ""}>
      <option value="">— select a column —</option>
      {candidates.map((col) => (
        <option key={col.id} value={col.id}>
          {col.name}{col.pk ? " (PK)" : col.unique ? " (UQ)" : " (not PK/UQ)"}
        </option>
      ))}
    </SelectInput>
  );
  const noTarget = candidates.length === 0 && <span className="text-xs text-amber-600">{refTable?.tableName} has no primary key or unique column to reference.</span>;

  if (compact) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <span className="text-[10px] font-semibold text-sky-700">FK →</span>
        {tableSelect}
        {fkTable && (candidates.length ? columnSelect : noTarget)}
      </span>
    );
  }
  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-white p-2">
      <Field label="Foreign key — 1. Reference table">{tableSelect}</Field>
      {fkTable && (
        <Field label="2. Reference column (primary key / unique columns)">
          {columnSelect}
          {candidates.length === 0 && <p className="mt-1">{noTarget}</p>}
          {candidates.length > 0 && !fkColumn && <p className="mt-1 text-xs text-slate-400">Pick the column to complete the foreign key.</p>}
        </Field>
      )}
    </div>
  );
}
