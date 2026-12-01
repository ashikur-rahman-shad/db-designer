"use client";
import { groupChoices, groupPath, itemColumns, locateItem } from "@/domain/model";
import type { Column, ColumnGroup, TableModel } from "@/domain/types";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Checkbox } from "../atoms/Checkbox";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { SelectInput } from "../atoms/SelectInput";
import { Field } from "../molecules/Field";
import { ConnectedColumnEditor } from "./ConnectedColumnEditor";
import { Indexes } from "./Indexes";

/** Properties of one column group only (shown when a group row is clicked on the canvas). */
export function GroupPropertiesPanel({ table, group }: { table: TableModel; group: ColumnGroup }) {
  const st = useEditor.getState();
  const at = locateItem(table, group.id);
  const idx = at?.index ?? -1;
  const siblingCount = at?.list.length ?? 0;
  const path = groupPath(table, group.id);
  const parents = groupChoices(table, group.id);
  const columns = group.items.filter((i): i is Column => i.kind === "column");
  const subGroups = group.items.filter((i): i is ColumnGroup => i.kind === "group");
  const selectTable = () => st.select({ type: "table", id: table.id });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <span>Column group in</span>
        <button type="button" onClick={selectTable} className="mono font-semibold text-blue-600 hover:underline" title="Show all properties of the table">
          {table.name}
        </button>
        {path.length > 0 && <span>· in <b>{path.map((g) => g.name).join(" › ")}</b></span>}
      </div>
      <Field label="Group name">
        <TextInput value={group.name} onChange={(e) => st.updateGroup(table.id, group.id, { name: e.target.value })} className="font-semibold" />
      </Field>
      <Field label="Group description">
        <TextArea value={group.description} onChange={(e) => st.updateGroup(table.id, group.id, { description: e.target.value })} placeholder="What do these columns have in common?" />
      </Field>
      <Checkbox
        label="Collapsed on the diagram (view only, not saved)"
        checked={group.collapsed}
        onChange={(e) => st.updateGroup(table.id, group.id, { collapsed: e.target.checked })}
      />
      {(parents.length > 0 || path.length > 0) && (
        <Field label="Inside group">
          <SelectInput value={path.at(-1)?.id ?? ""} onChange={(e) => st.moveNode(table.id, group.id, e.target.value || null, null)}>
            <option value="">— none (table level) —</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </SelectInput>
        </Field>
      )}
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Columns in this group ({columns.length})</h3>
        <Button size="sm" className="ml-auto" onClick={() => st.addColumn(table.id, group.id)}>+ Column</Button>
      </div>
      <div className="space-y-2">
        {columns.map((c) => (
          <ConnectedColumnEditor key={c.id} table={table} column={c} siblings={group.items} groupId={group.id} />
        ))}
        {columns.length === 0 && <p className="text-sm italic text-slate-400">No columns directly in this group.</p>}
      </div>
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sub-groups ({subGroups.length})</h3>
        <Button size="sm" className="ml-auto" onClick={() => st.addGroup(table.id, group.id)}>+ Sub-group</Button>
      </div>
      {subGroups.length > 0 && (
        <ul className="space-y-1">
          {subGroups.map((g) => {
            const n = itemColumns(g.items).length;
            return (
              <li key={g.id}>
                <button
                  type="button" onClick={() => st.select({ type: "group", tableId: table.id, id: g.id })}
                  className="flex w-full items-center gap-2 rounded border border-slate-200 px-2 py-1 text-left text-sm hover:bg-slate-50"
                  title="Show this sub-group's properties"
                >
                  <span className="font-semibold">{g.name}</span>
                  <span className="ml-auto text-xs text-slate-500">{n} {n === 1 ? "column" : "columns"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Indexes table={table} onlyColumnIds={itemColumns(group.items).map((c) => c.id)} canAdd={false} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={idx <= 0} onClick={() => st.moveItem(table.id, group.id, -1)}>Move up</Button>
        <Button size="sm" disabled={idx >= siblingCount - 1} onClick={() => st.moveItem(table.id, group.id, 1)}>Move down</Button>
      </div>
      <Button
        variant="danger" className="w-full"
        onClick={() => { if (confirm(`Delete group “${group.name}”? Its columns and sub-groups are kept.`)) { st.deleteGroup(table.id, group.id); selectTable(); } }}
      >
        Delete group (keeps columns and sub-groups)
      </Button>
      <Button size="sm" onClick={selectTable}>All table properties</Button>
    </div>
  );
}
