"use client";
import { useState } from "react";
import { scenarioParentGroup, transactionNumbers, transactionRows } from "@/domain/model";
import type { Scenario } from "@/domain/types";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Chip } from "../atoms/Chip";
import { SelectInput } from "../atoms/SelectInput";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { Field } from "../molecules/Field";
import { ScenarioGroupOptions } from "./ScenarioGroupPropertiesPanel";

/** Properties panel for a scenario: the only place a scenario is edited (the Scenarios panel and its view are read-only). */
export function ScenarioPropertiesPanel({ sc }: { sc: Scenario }) {
  const data = useEditor((s) => s.data);
  const st = useEditor.getState();
  const [draft, setDraft] = useState<string | null>(null);
  const [addTx, setAddTx] = useState("");
  const known = transactionNumbers(data);
  const allTx = [...new Set([...known, ...sc.transactionNos])].sort((a, b) => a - b);
  const taken = (n: number) => data.scenarios.some((x) => x.id !== sc.id && x.number === n);
  const draftNo = draft !== null && /^\d+$/.test(draft.trim()) ? Number(draft.trim()) : null;
  const numberError = draft === null ? null : draftNo === null ? "Type a whole number." : taken(draftNo) ? `Scenario #${draftNo} already exists.` : null;
  const has = (n: number) => sc.transactionNos.includes(n);
  const setTx = (nos: number[]) => st.updateScenario(sc.id, { transactionNos: nos });
  const groupId = scenarioParentGroup(data, sc.id)?.id ?? null;
  const empty = sc.transactionNos.filter((n) => transactionRows(data, n).length === 0);

  const addTyped = () => {
    const n = addTx.trim() ? Number(addTx.trim()) : NaN;
    if (Number.isInteger(n) && n >= 0 && !has(n)) setTx([...sc.transactionNos, n]);
    setAddTx("");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">Scenario</span>
      </div>
      <div className="grid grid-cols-[5rem_1fr] gap-2">
        <Field label="Number">
          <TextInput
            inputMode="numeric" value={draft ?? String(sc.number)} aria-label="Scenario number" aria-invalid={!!numberError}
            onChange={(e) => {
              setDraft(e.target.value);
              const v = e.target.value.trim();
              if (/^\d+$/.test(v) && !taken(Number(v))) st.updateScenario(sc.id, { number: Number(v) });
            }}
            onBlur={() => setDraft(null)}
            className={`mono ${numberError ? "!border-red-400" : ""}`}
          />
        </Field>
        <Field label="Name">
          <TextInput value={sc.name} onChange={(e) => st.updateScenario(sc.id, { name: e.target.value })} placeholder="e.g. Customer places an order" />
        </Field>
      </div>
      {numberError && <p className="text-xs text-red-600">{numberError} The number must be unique.</p>}
      <Field label="Description">
        <TextArea rows={4} value={sc.description} onChange={(e) => st.updateScenario(sc.id, { description: e.target.value })} placeholder="What happens in this scenario?" />
      </Field>
      <Field label="Group">
        <div className="flex gap-1">
          <SelectInput
            value={groupId ?? ""} aria-label="Scenario group"
            onChange={(e) => {
              // Moving to another group puts it at the end of that group.
              if (e.target.value !== "__new") return st.moveScenarioNode(sc.id, e.target.value || null, null);
              const gid = st.addScenarioGroup(groupId);
              st.moveScenarioNode(sc.id, gid, null);
              st.select({ type: "scenarioGroup", id: gid });
            }}
          >
            <option value="">— none —</option>
            <ScenarioGroupOptions data={data} />
            <option value="__new">＋ New group…</option>
          </SelectInput>
          {groupId && (
            <Button size="sm" onClick={() => st.select({ type: "scenarioGroup", id: groupId })} title="Edit the group">Edit</Button>
          )}
        </div>
      </Field>
      <Field label={`Transactions (${sc.transactionNos.length})`}>
        {allTx.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {allTx.map((n) => (
              <Chip
                key={n} on={has(n)} onClick={() => setTx(has(n) ? sc.transactionNos.filter((x) => x !== n) : [...sc.transactionNos, n])}
                className={`mono !text-xs ${known.includes(n) ? "" : "!border-dashed"}`}
                title={known.includes(n) ? "Click to add / remove" : "No dummy row has this transaction no yet"}
              >T{n}</Chip>
            ))}
          </div>
        ) : (
          <p className="text-xs italic text-slate-400">No transaction nos in the dummy data yet.</p>
        )}
        <div className="mt-1.5 flex gap-1">
          <TextInput
            inputMode="numeric" value={addTx} onChange={(e) => setAddTx(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") addTyped(); }}
            placeholder="Add transaction no…" aria-label="Add transaction no" className="mono !text-xs"
          />
          <Button size="sm" disabled={!addTx} onClick={addTyped}>Add</Button>
        </div>
        <p className="mt-1 text-xs text-slate-400">Transaction nos are the ones typed in the tables&apos; dummy data (Tx no column).</p>
        {empty.length > 0 && <p className="mt-1 text-xs text-amber-700">No dummy row has transaction {empty.map((n) => `T${n}`).join(", ")} yet.</p>}
      </Field>
      <div className="border-t border-slate-200 pt-3">
        <Button variant="danger" size="sm" onClick={() => confirm(`Delete scenario #${sc.number}${sc.name ? ` “${sc.name}”` : ""}?`) && st.deleteScenario(sc.id)}>
          Delete scenario
        </Button>
      </div>
    </div>
  );
}
