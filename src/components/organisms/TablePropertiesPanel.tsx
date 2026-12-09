"use client";
import { useRef, useState, type ReactNode } from "react";
import { tableLayout } from "@/domain/layout";
import { draggedIds } from "@/domain/rowDrag";
import type { Column, ColumnGroup, TableItem, TableModel } from "@/domain/types";
import { useEditor, useReadOnly } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { IconButton } from "../atoms/IconButton";
import { SelectInput } from "../atoms/SelectInput";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { ColorPicker } from "../molecules/ColorPicker";
import { SectionHeader } from "../molecules/SectionHeader";
import { allColumns, allGroups, duplicateTxRowIds, itemColumns } from "@/domain/model";
import { Field } from "../molecules/Field";
import { ConnectedColumnEditor } from "./ConnectedColumnEditor";
import { Indexes } from "./Indexes";
import { TableGroupField } from "./TableGroupField";

type Drag = { type: "column" | "group"; id: string };
type Hint = { id: string; pos: "before" | "after" | "into" };
type Plan = { container: string | null; before: string | null };

const HINT_CLASS: Record<Hint["pos"], string> = {
  before: "shadow-[0_-3px_0_0_#2563eb]",
  after: "shadow-[0_3px_0_0_#2563eb]",
  into: "ring-2 ring-blue-500 rounded-md",
};

export function TablePropertiesPanel({ table }: { table: TableModel }) {
  const data = useEditor((s) => s.data);
  const pc = useEditor((s) => s.panelCollapse);
  const st = useEditor.getState();
  // Read-only (View mode, an old version): no drag handles (the fields are disabled by the panel's fieldset).
  const readOnly = useReadOnly();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const plan = useRef<Plan | null>(null);
  // Mirrors `drag` synchronously: dragover can fire before React re-renders with the new state.
  const dragRef = useRef<Drag | null>(null);

  const groups = allGroups(table);

  // ---- drag & drop ----------------------------------------------------------
  const info = new Map<string, { kind: "column" | "group"; container: string | null; siblings: string[] }>();
  const index = (items: TableItem[], container: string | null) => {
    const ids = items.map((i) => i.id);
    for (const i of items) {
      info.set(i.id, { kind: i.kind, container, siblings: ids });
      if (i.kind === "group") index(i.items, i.id);
    }
  };
  index(table.items, null);
  /** The dragged row and, for a group, everything in it: nothing can be dropped there. */
  const moving = () => (dragRef.current ? draggedIds(table.items, dragRef.current) : new Set<string>());
  const nextOf = (id: string) => {
    const sib = info.get(id)!.siblings;
    return sib[sib.indexOf(id) + 1] ?? null;
  };

  const reset = () => { dragRef.current = null; setDrag(null); setHint(null); plan.current = null; };
  const accept = (e: React.DragEvent, h: Hint, p: Plan) => {
    e.preventDefault();
    e.stopPropagation();
    plan.current = p;
    setHint((cur) => (cur && cur.id === h.id && cur.pos === h.pos ? cur : h));
  };

  /** Hovering over an existing column / group header. */
  const over = (overId: string, e: React.DragEvent) => {
    const o = info.get(overId);
    const drag = dragRef.current;
    if (!drag || !o || moving().has(overId)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const rel = (e.clientY - r.top) / r.height;
    // Columns and groups alike: a group goes anywhere but into itself (or its own sub-groups).
    if (o.kind === "group") {
      if (rel < 0.25) return accept(e, { id: overId, pos: "before" }, { container: o.container, before: overId });
      const g = groups.find((x) => x.id === overId)!;
      return accept(e, { id: overId, pos: "into" }, { container: overId, before: g.items[0]?.id ?? null });
    }
    const after = rel >= 0.5;
    accept(e, { id: overId, pos: after ? "after" : "before" }, { container: o.container, before: after ? nextOf(overId) : overId });
  };

  /** Hovering over the "append here" zone at the end of the table or of a group. */
  const overEnd = (container: string | null, e: React.DragEvent) => {
    const drag = dragRef.current;
    if (!drag || (container && moving().has(container))) return;
    accept(e, { id: `end:${container ?? "root"}`, pos: "into" }, { container, before: null });
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const drag = dragRef.current;
    if (drag && plan.current) st.moveNode(table.id, drag.id, plan.current.container, plan.current.before);
    reset();
  };

  const startDrag = (d: Drag) => (e: React.DragEvent) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", d.id);
    const row = (e.currentTarget as HTMLElement).closest("[data-dnd-row]");
    if (row) e.dataTransfer.setDragImage(row, 12, 12);
    dragRef.current = d;
    setDrag(d);
  };

  const hc = (id: string) => (hint?.id === id ? HINT_CLASS[hint.pos] : "");

  const renderColumn = (c: Column, siblings: { id: string }[], groupId: string) => (
    <div
      key={c.id}
      data-dnd-row
      onDragOver={(e) => over(c.id, e)}
      onDrop={drop}
      className={`${hc(c.id)} ${drag?.id === c.id ? "opacity-40" : ""}`}
    >
      <ConnectedColumnEditor
        table={table}
        column={c}
        siblings={siblings}
        groupId={groupId}
        onHandleDragStart={readOnly ? undefined : startDrag({ type: "column", id: c.id })}
        onHandleDragEnd={reset}
      />
    </div>
  );

  /** The columns and groups of one container (the table, or a group: recursively, for sub-groups). */
  const renderItems = (items: TableItem[], groupId = ""): ReactNode[] =>
    items.map((item, idx) => (item.kind === "column" ? renderColumn(item, items, groupId) : renderGroup(item, idx, items.length)));

  const renderGroup = (item: ColumnGroup, idx: number, count: number) => (
    <div key={item.id} data-dnd-row className={`rounded-md border border-indigo-200 bg-indigo-50/50 p-1.5 ${drag?.id === item.id ? "opacity-40" : ""}`}>
      <div onDragOver={(e) => over(item.id, e)} onDrop={drop} className={`rounded-md ${hc(item.id)}`}>
        <div className="flex items-center gap-1">
          {!readOnly && <span
            draggable
            onDragStart={startDrag({ type: "group", id: item.id })}
            onDragEnd={reset}
            title="Drag to move the group (also into / out of another group)"
            className="cursor-grab select-none px-0.5 text-slate-400 hover:text-slate-700 active:cursor-grabbing"
          >⋮⋮</span>}
          <IconButton onClick={() => st.togglePanelGroup(item.id)} aria-expanded={!pc.groups.includes(item.id)} aria-label="Collapse / expand group in the panel" title="Collapse / expand this group here">
            <span className={`inline-block transition-transform ${pc.groups.includes(item.id) ? "" : "rotate-90"}`}>▶</span>
          </IconButton>
          <TextInput value={item.name} onChange={(e) => st.updateGroup(table.id, item.id, { name: e.target.value })} aria-label="Group name" className="font-semibold" />
          <span className="shrink-0 text-[10px] text-slate-400" title="Columns in the group (sub-groups included)">{itemColumns(item.items).length}</span>
          <IconButton
            active={!item.collapsed} onClick={() => st.updateGroup(table.id, item.id, { collapsed: !item.collapsed })}
            aria-label="Toggle group on the diagram" title={item.collapsed ? "Collapsed on the diagram — click to unfold it there" : "Unfolded on the diagram — click to collapse it there"}
          >{item.collapsed ? "⊞" : "⊟"}</IconButton>
          <IconButton disabled={idx === 0} onClick={() => st.moveItem(table.id, item.id, -1)} aria-label="Move group up">▲</IconButton>
          <IconButton disabled={idx === count - 1} onClick={() => st.moveItem(table.id, item.id, 1)} aria-label="Move group down">▼</IconButton>
          <IconButton onClick={() => st.deleteGroup(table.id, item.id)} aria-label="Delete group (keeps columns and sub-groups)" title="Delete group (its columns and sub-groups are kept)" className="hover:!bg-red-100 hover:!text-red-600">✕</IconButton>
        </div>
        {!pc.groups.includes(item.id) && <TextArea
          value={item.description} placeholder="Group description"
          onChange={(e) => st.updateGroup(table.id, item.id, { description: e.target.value })}
          className="mt-1.5"
        />}
      </div>
      {!pc.groups.includes(item.id) && <div className="mt-1.5 space-y-1.5 border-l-2 border-indigo-200 pl-2">
        {renderItems(item.items, item.id)}
        <div
          onDragOver={(e) => overEnd(item.id, e)}
          onDrop={drop}
          className={`flex min-h-8 items-center rounded-md border border-dashed ${hc(`end:${item.id}`)} ${drag ? "border-indigo-300" : "border-transparent"}`}
        >
          <Button size="sm" variant="ghost" onClick={() => st.addColumn(table.id, item.id)}>+ Column in group</Button>
          <Button size="sm" variant="ghost" onClick={() => st.addGroup(table.id, item.id)} title="Add a group inside this group">+ Sub-group</Button>
          {drag && <span className="ml-auto pr-2 text-[11px] text-indigo-400">drop to add to group</span>}
        </div>
      </div>}
    </div>
  );

  return (
    <div className="space-y-4" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHint(null); }}>
      <div className="space-y-3">
        <Field label="Table name">
          <TextInput value={table.name} onChange={(e) => st.updateTable(table.id, { name: e.target.value })} className="mono font-semibold" />
        </Field>
        <Field label="Short description">
          <TextInput value={table.shortDescription} onChange={(e) => st.updateTable(table.id, { shortDescription: e.target.value })} placeholder="One line: what does this table store?" />
        </Field>
        <Field label="Detailed description">
          <TextArea value={table.description} onChange={(e) => st.updateTable(table.id, { description: e.target.value })} placeholder="The details: rules, lifecycle, where the data comes from…" />
        </Field>
        <p className="-mt-1.5 text-xs text-slate-400">The diagram shows the short description; the table view shows both.</p>
        <Field label="Color">
          <ColorPicker value={table.color} onChange={(color) => st.updateTable(table.id, { color })} />
        </Field>
        <TableGroupField table={table} />
        <Field label="Width">
          <div className="flex items-center gap-2">
            <SelectInput
              value={table.autoWidth ? "auto" : "fixed"}
              onChange={(e) =>
                st.updateTable(table.id, e.target.value === "auto"
                  ? { autoWidth: true }
                  : { autoWidth: false, width: tableLayout(data, table, {}, useEditor.getState().settings).width })
              }
              aria-label="Width mode"
            >
              <option value="auto">Auto (fits content)</option>
              <option value="fixed">Fixed</option>
            </SelectInput>
            {!table.autoWidth && (
              <TextInput
                type="number" min={160} step={10} value={table.width} aria-label="Fixed width in px"
                onChange={(e) => st.updateTable(table.id, { width: Math.max(160, Math.round(Number(e.target.value) / 10) * 10 || 240) })}
                className="!w-24"
              />
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">Dragging the table&apos;s right edge switches it to a fixed width.</p>
        </Field>
      </div>

      <div className="flex items-center gap-2 border-t border-slate-200 pt-3">
        <Button size="sm" variant="ghost" title="Collapse the Columns, every column group, Indexes and Dummy data"
          onClick={() => st.setPanelCollapse({ columns: true, indexes: true, dummyData: true, groups: groups.map((g) => g.id) })}>⊟ Collapse all</Button>
        <Button size="sm" variant="ghost" title="Expand the Columns, every column group, Indexes and Dummy data"
          onClick={() => st.setPanelCollapse({ columns: false, indexes: false, dummyData: false, groups: [] })}>⊞ Expand all</Button>
      </div>

      <SectionHeader
        title="Columns" open={!pc.columns} count={allColumns(table).length}
        onToggle={() => st.setPanelCollapse({ columns: !pc.columns })}
        actions={<>
          <Button size="sm" onClick={() => { st.addColumn(table.id); st.setPanelCollapse({ columns: false }); }}>+ Column</Button>
          <Button size="sm" onClick={() => { st.addGroup(table.id); st.setPanelCollapse({ columns: false }); }}>+ Group</Button>
        </>}
      />

      {!pc.columns && <div className="space-y-2">
        {renderItems(table.items)}
        {table.items.length === 0 && <p className="text-sm italic text-slate-400">No columns yet.</p>}
        {drag && (
          <div
            onDragOver={(e) => overEnd(null, e)}
            onDrop={drop}
            className={`flex min-h-8 items-center justify-center rounded-md border border-dashed border-slate-300 text-[11px] text-slate-400 ${hc("end:root")}`}
          >
            drop here for end of table (outside any group)
          </div>
        )}
      </div>}

      <Indexes table={table} open={!pc.indexes} onToggle={() => st.setPanelCollapse({ indexes: !pc.indexes })} />

      <DummyDataSummary table={table} open={!pc.dummyData} onToggle={() => st.setPanelCollapse({ dummyData: !pc.dummyData })} />

      <Button variant="danger" className="w-full" onClick={() => confirm(`Delete table “${table.name}”?`) && st.deleteTable(table.id)}>
        Delete table
      </Button>
    </div>
  );
}

/** Compact view of the table's dummy rows; the rows are edited in the table view's "Dummy data" tab. */
function DummyDataSummary({ table, open, onToggle }: { table: TableModel; open: boolean; onToggle: () => void }) {
  const data = useEditor((s) => s.data);
  const st = useEditor.getState();
  const rows = table.dummyRows ?? [];
  const cols = allColumns(table);
  const dup = duplicateTxRowIds(data);
  const missing = rows.filter((r) => r.txNo === null || r.subTxNo === null).length;
  const sorted = [...rows].sort((a, b) => (a.txNo ?? Infinity) - (b.txNo ?? Infinity) || (a.subTxNo ?? Infinity) - (b.subTxNo ?? Infinity));
  return (
    <div className="space-y-2">
      <SectionHeader
        title="Dummy data" open={open} onToggle={onToggle} count={rows.length}
        actions={<Button size="sm" onClick={() => st.openDetailTab(table.id, "data")} title="Edit the rows in the table view">Edit rows</Button>}
      />
      {open && (rows.length === 0 ? (
        <p className="text-sm italic text-slate-400">No dummy rows. Each row has a transaction no and a sub-transaction no that you type.</p>
      ) : (
        <>
          <ul className="space-y-0.5 text-xs">
            {sorted.slice(0, 12).map((r) => (
              <li key={r.id} className="flex gap-2 truncate">
                <span className={`mono shrink-0 rounded px-1 ${dup.has(r.id) ? "bg-red-100 text-red-700" : r.txNo === null || r.subTxNo === null ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                  T{r.txNo ?? "?"}.{r.subTxNo ?? "?"}
                </span>
                {r.name && <span className="shrink-0 font-medium text-slate-700" title={r.description || undefined}>{r.name}</span>}
                <span className="mono truncate text-slate-500">{cols.filter((c) => r.values[c.id] !== undefined).map((c) => `${c.name}=${r.values[c.id]}`).join(", ") || "(all NULL)"}</span>
              </li>
            ))}
          </ul>
          {rows.length > 12 && <p className="text-xs text-slate-400">… and {rows.length - 12} more.</p>}
          {missing > 0 && <p className="text-xs text-amber-700">{missing} row{missing > 1 ? "s have" : " has"} no transaction / sub-transaction no yet.</p>}
          {rows.some((r) => dup.has(r.id)) && <p className="text-xs text-red-600">Some transaction / sub-transaction pairs are used twice in the design.</p>}
        </>
      ))}
    </div>
  );
}
