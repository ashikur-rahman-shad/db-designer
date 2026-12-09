"use client";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { groupChoices, itemColumns, locateItem, relationshipFor } from "@/domain/model";
import type { TableModel } from "@/domain/types";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Chip } from "../atoms/Chip";
import { IconButton } from "../atoms/IconButton";
import { SelectInput } from "../atoms/SelectInput";
import { ColorPicker } from "../molecules/ColorPicker";
import { TYPES } from "../molecules/ColumnEditor";
import { ForeignKeyPicker } from "../molecules/ForeignKeyPicker";
import { fkOptionsOf } from "./ConnectedColumnEditor";
import type { CardField, CardGrid } from "./TableCard";

/**
 * In-place editing of one row of the table view (double-click a column or group row, or the header for the table). The cells the view shows
 * become inputs, lined up with the table's grid; the properties it does not show (flags, foreign key, group, ...)
 * follow on the next line. Changes apply as you type, like in the Properties panel.
 * Enter, Escape, "Done" or a click outside the row ends the editing.
 */

const input = "w-full min-w-0 rounded border border-slate-300 bg-white px-1 py-0.5 text-xs outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const mono = "mono";

interface Common {
  table: TableModel;
  /** Ends the editing. */
  onDone: () => void;
  /** Natural height of the editor (the row is grown to it). */
  onHeight: (h: number) => void;
}

/** Shared frame: reports its height, ends on Escape / outside click, focuses the requested field. */
function Frame({ onDone, onHeight, focus, children, className = "" }: Omit<Common, "table"> & { focus?: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Including the row's own padding / border above the editor (the row is the offset parent), plus its bottom border.
    const report = () => onHeight(el.offsetTop + Math.ceil(el.getBoundingClientRect().height) + 2);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onHeight]);

  // Focus the double-clicked field (or the first one) and select its text.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    window.getSelection()?.removeAllRanges(); // the word the double-click selected
    const target = (focus && el.querySelector<HTMLElement>(`[data-edit="${focus}"]`)) || el.querySelector<HTMLElement>("[data-edit]");
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
    // Run once, when the editing starts.
  }, []);

  // A pointer-down outside the row (and outside any dialog) ends the editing.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || ref.current?.parentElement?.contains(t) || t.closest?.("[role=dialog], [data-inline-edit-control]")) return;
      done.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      // Keep the table view's own handlers (select / toggle a group) out of the editing.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (e.key === "Escape" || (e.key === "Enter" && (tag === "INPUT" || e.metaKey || e.ctrlKey))) {
          e.preventDefault();
          e.stopPropagation(); // Escape would otherwise close the table view
          done.current();
        }
      }}
    >
      {children}
    </div>
  );
}

const Labeled = ({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) => (
  <label className={`flex min-w-0 items-center gap-1 ${className}`}>
    <span className="shrink-0 text-[10px] text-slate-500">{label}</span>
    {children}
  </label>
);

export function ColumnRowEditor({ table, columnId, grid, focus, onDone, onHeight }: Common & { columnId: string; grid: CardGrid; focus?: CardField }) {
  const data = useEditor((s) => s.data);
  const st = useEditor.getState();
  const at = locateItem(table, columnId);
  const c = at?.list[at.index];
  if (!at || !c || c.kind !== "column") return null;
  const group = at.parent;
  const siblings = at.list;
  const idx = at.index;
  const rel = relationshipFor(data, table.id, c.id);
  const set = (patch: Parameters<typeof st.updateColumn>[2]) => st.updateColumn(table.id, c.id, patch);
  const groups = groupChoices(table);
  const has = (f: CardField) => grid.col(f) > 0;
  const cellCls = "min-w-0 border-l border-black/[0.06] px-1 pt-1.5";

  const description = <textarea data-edit="desc" rows={2} value={c.description} onChange={(e) => set({ description: e.target.value })} placeholder="Description" aria-label="Description" className={`${input} resize-y`} />;
  const enumValues = <input data-edit="enum" value={c.enumValues} onChange={(e) => set({ enumValues: e.target.value })} placeholder="e.g. draft, paid" aria-label="Enum values (comma separated)" title="Enum values (comma separated)" className={`${input} ${mono}`} />;
  const defaultValue = <input data-edit="details" value={c.defaultValue} onChange={(e) => set({ defaultValue: e.target.value })} placeholder="e.g. 0, 'x'" aria-label="Default" className={`${input} ${mono}`} />;
  const check = <input value={c.check} onChange={(e) => set({ check: e.target.value })} placeholder="e.g. price >= 0" aria-label="Check" className={`${input} ${mono}`} />;

  return (
    <Frame onDone={onDone} onHeight={onHeight} focus={focus} className="pb-1.5">
      {/* Line 1: the cells the table shows, as inputs. */}
      <div className="grid" style={{ gridTemplateColumns: grid.template }}>
        <div className="flex justify-center pt-2.5 text-slate-400" style={{ gridColumn: 1 }} title="Editing">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
        </div>
        <div className={cellCls} style={{ gridColumn: grid.col("name") }}>
          <input data-edit="name" value={c.name} onChange={(e) => set({ name: e.target.value })} aria-label="Column name" className={`${input} ${mono} ${c.primaryKey ? "font-semibold" : ""}`} />
        </div>
        <div className={cellCls} style={{ gridColumn: grid.col("type") }}>
          <input data-edit="type" value={c.dataType} list="dbd-inline-types" onChange={(e) => set({ dataType: e.target.value })} aria-label="Data type" className={`${input} ${mono}`} />
        </div>
        {has("desc") && <div className={cellCls} style={{ gridColumn: grid.col("desc") }}>{description}</div>}
        {has("enum") && <div className={cellCls} style={{ gridColumn: grid.col("enum") }}>{enumValues}</div>}
        {has("details") && (
          <div className={`${cellCls} space-y-1`} style={{ gridColumn: grid.col("details") }}>
            <Labeled label="default">{defaultValue}</Labeled>
            <Labeled label="check">{check}</Labeled>
          </div>
        )}
      </div>

      {/* Line 2: what the table does not show as its own cells. */}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 pr-2" style={{ paddingLeft: grid.keyWidth }}>
        <span className="flex gap-1">
          <Chip on={c.primaryKey} onClick={() => set({ primaryKey: !c.primaryKey })} title="Primary key">PK</Chip>
          <Chip on={c.notNull} onClick={() => set({ notNull: !c.notNull })} title="NOT NULL">NN</Chip>
          <Chip on={c.unique} onClick={() => set({ unique: !c.unique })} title="UNIQUE">UQ</Chip>
          <Chip on={c.autoIncrement} onClick={() => set({ autoIncrement: !c.autoIncrement })} title="Identity / auto increment">AI</Chip>
          <Chip on={c.logicalErd} onClick={() => set({ logicalErd: !c.logicalErd })} title="Show in the logical view (columns with a mandatory property — see Settings — are always shown)">Logical</Chip>
        </span>
        <ForeignKeyPicker
          compact
          value={rel ? `${rel.toTableId}:${rel.toColumnId}` : ""}
          options={fkOptionsOf(data)}
          onChange={(v) => {
            const [tableId, colId] = v.split(":");
            st.setForeignKey(table.id, c.id, v ? { tableId, columnId: colId } : null);
          }}
        />
        {groups.length > 0 && (
          <Labeled label="Group">
            <SelectInput value={group?.id ?? ""} onChange={(e) => st.moveColumnToGroup(table.id, c.id, e.target.value || null)} className="!w-auto !py-0.5 text-xs">
              <option value="">— no group —</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </SelectInput>
          </Labeled>
        )}
        {!has("enum") && <Labeled label="Enum" className="w-44">{enumValues}</Labeled>}
        {!has("details") && <>
          <Labeled label="Default" className="w-36">{defaultValue}</Labeled>
          <Labeled label="Check" className="w-44">{check}</Labeled>
        </>}
        {!has("desc") && <div className="basis-full">{description}</div>}
        <span className="ml-auto flex items-center gap-1">
          <IconButton disabled={idx <= 0} onClick={() => st.moveColumn(table.id, c.id, -1)} aria-label="Move column up" title="Move up">▲</IconButton>
          <IconButton disabled={idx >= siblings.length - 1} onClick={() => st.moveColumn(table.id, c.id, 1)} aria-label="Move column down" title="Move down">▼</IconButton>
          <Button size="sm" variant="danger" onClick={() => { st.deleteColumn(table.id, c.id); st.select({ type: "table", id: table.id }); onDone(); }}>Delete</Button>
          <Button size="sm" variant="primary" onClick={onDone} title="Finish editing (Enter / Esc)">Done</Button>
        </span>
      </div>
      <datalist id="dbd-inline-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
    </Frame>
  );
}

export function GroupRowEditor({ table, groupId, onDone, onHeight, onEditColumn }: Common & { groupId: string; onEditColumn: (columnId: string) => void }) {
  const st = useEditor.getState();
  const at = locateItem(table, groupId);
  const g = at?.list[at.index];
  if (!at || !g || g.kind !== "group") return null;
  const idx = at.index;
  const n = itemColumns(g.items).length;
  // Where the group may move: the table level or any group but itself and its own sub-groups.
  const parents = groupChoices(table, g.id);

  return (
    <Frame onDone={onDone} onHeight={onHeight} className="space-y-1.5 pb-2">
      <div className="flex items-center gap-1.5">
        <input data-edit="name" value={g.name} onChange={(e) => st.updateGroup(table.id, g.id, { name: e.target.value })} aria-label="Group name" className={`${input} font-semibold`} />
        <span className="shrink-0 rounded-full bg-black/[0.08] px-1.5 text-[10px] font-medium text-slate-600" style={{ lineHeight: "16px" }}>{n} {n === 1 ? "column" : "columns"}</span>
      </div>
      <textarea
        rows={2} value={g.description} onChange={(e) => st.updateGroup(table.id, g.id, { description: e.target.value })}
        placeholder="Group description: what do these columns have in common?" aria-label="Group description" className={`${input} resize-y`}
      />
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" onClick={() => onEditColumn(st.addColumn(table.id, g.id))} title="Add a column to this group and edit it">+ Column</Button>
        <Button size="sm" onClick={() => st.addGroup(table.id, g.id)} title="Add a group inside this group">+ Sub-group</Button>
        <IconButton disabled={idx <= 0} onClick={() => st.moveItem(table.id, g.id, -1)} aria-label="Move group up" title="Move up">▲</IconButton>
        <IconButton disabled={idx >= at.list.length - 1} onClick={() => st.moveItem(table.id, g.id, 1)} aria-label="Move group down" title="Move down">▼</IconButton>
        {(parents.length > 0 || at.parent) && (
          <Labeled label="In group">
            <SelectInput value={at.parent?.id ?? ""} onChange={(e) => st.moveNode(table.id, g.id, e.target.value || null, null)} className="!w-auto !py-0.5 text-xs">
              <option value="">— none (table level) —</option>
              {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </SelectInput>
          </Labeled>
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button
            size="sm" variant="danger"
            onClick={() => { if (confirm(`Delete group “${g.name}”? Its columns and sub-groups are kept.`)) { st.deleteGroup(table.id, g.id); st.select({ type: "table", id: table.id }); onDone(); } }}
          >
            Delete group
          </Button>
          <Button size="sm" variant="primary" onClick={onDone} title="Finish editing (Enter / Esc)">Done</Button>
        </span>
      </div>
    </Frame>
  );
}

/** The table itself, edited in place of its header: name, colour, table group, description; adds columns / groups. */
export function TableHeaderEditor({ table, onDone, onHeight, onEditColumn }: Common & { onEditColumn: (columnId: string) => void }) {
  const st = useEditor.getState();
  const tableGroups = useEditor((s) => s.data.tableGroups);
  return (
    <Frame onDone={onDone} onHeight={onHeight} className="space-y-1.5 pb-2 text-xs text-white">
      <div className="flex items-center gap-1.5">
        <input data-edit="name" value={table.name} onChange={(e) => st.updateTable(table.id, { name: e.target.value })} aria-label="Table name" className={`${input} text-sm font-semibold text-slate-900`} />
        <Button size="sm" variant="secondary" onClick={onDone} title="Finish editing (Enter / Esc)">Done</Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <ColorPicker value={table.color} onChange={(color) => st.updateTable(table.id, { color })} />
        <label className="flex items-center gap-1">
          <span className="text-[10px] text-white/80">Table group</span>
          <SelectInput value={table.groupId ?? ""} onChange={(e) => st.setTableGroup(table.id, e.target.value || null)} className="!w-auto !py-0.5 text-xs text-slate-900">
            <option value="">— none —</option>
            {tableGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </SelectInput>
        </label>
      </div>
      <input
        value={table.shortDescription} onChange={(e) => st.updateTable(table.id, { shortDescription: e.target.value })}
        placeholder="Short description (shown on the diagram)" aria-label="Short description" className={`${input} text-slate-900`}
      />
      <textarea
        rows={2} value={table.description} onChange={(e) => st.updateTable(table.id, { description: e.target.value })}
        placeholder="Detailed description" aria-label="Detailed description" className={`${input} resize-y text-slate-900`}
      />
      <div className="flex flex-wrap gap-1">
        <Button size="sm" onClick={() => onEditColumn(st.addColumn(table.id))} title="Add a column at the end of the table and edit it">+ Column</Button>
        <Button size="sm" onClick={() => st.addGroup(table.id)} title="Add a column group at the end of the table">+ Column group</Button>
      </div>
    </Frame>
  );
}
