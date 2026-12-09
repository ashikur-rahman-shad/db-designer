"use client";
import { findColumn, findGroup } from "@/domain/model";
import { MIN_REGION_POINTS } from "@/domain/region";
import { useEditor, useReadOnly, type CanvasMenuTarget } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Checkbox } from "../atoms/Checkbox";
import { SelectInput } from "../atoms/SelectInput";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { ColorPicker } from "../molecules/ColorPicker";
import { Field } from "../molecules/Field";
import { PointerPopover } from "../molecules/PointerPopover";

/** What the menu is called, for its heading and its accessible name. */
const TITLE: Record<CanvasMenuTarget["type"], string> = {
  table: "Table", column: "Column", group: "Column group", region: "Region", regionPoint: "Region corner", canvas: "Canvas",
};

/**
 * The canvas right-click menu: the basic properties of whatever was right-clicked, so a name, a description or a
 * colour can be changed without going to the Properties panel. Everything it offers is an ordinary store action, so
 * edits appear on the canvas as they are typed and undo as one step.
 *
 * It is read-only when the design is (View mode, the simulation, an old version): the fields still show what is
 * there, and the actions that would change the design are not offered.
 */
export function CanvasContextMenu() {
  const menu = useEditor((s) => s.canvasMenu);
  const data = useEditor((s) => s.data);
  const readOnly = useReadOnly();
  const st = useEditor.getState();
  const close = () => st.closeCanvasMenu();
  if (!menu) return null;

  const t = menu.target;
  const table = t.type === "table" ? data.tables.find((x) => x.id === t.id)
    : t.type === "column" || t.type === "group" ? data.tables.find((x) => x.id === t.tableId)
    : undefined;
  const column = t.type === "column" ? findColumn(table, t.id) : undefined;
  const group = t.type === "group" ? findGroup(table, t.id) : undefined;
  const region = t.type === "region" ? data.regions.find((r) => r.id === t.id) : undefined;
  const cornerOf = t.type === "regionPoint" ? data.regions.find((r) => r.id === t.id) : undefined;
  // The thing it is about is gone (deleted in another way, an old version reloaded): nothing to show.
  if ((t.type === "table" && !table) || (t.type === "column" && !column) || (t.type === "group" && !group) || (t.type === "region" && !region)) return null;
  if (t.type === "regionPoint" && (!cornerOf || t.index >= cornerOf.points.length)) return null;

  /** An action that changes the design and then closes the menu. */
  const act = (fn: () => void) => () => { fn(); close(); };
  const confirmed = (message: string, fn: () => void) => () => { if (confirm(message)) { fn(); close(); } };

  return (
    <PointerPopover x={menu.at.x} y={menu.at.y} onClose={close} label={`${TITLE[t.type]} menu`} className="w-64">
      <div className="mb-2 flex items-center gap-2 border-b border-slate-200 pb-1.5">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">{TITLE[t.type]}</h2>
        {table && t.type !== "table" && <span className="mono ml-auto truncate text-[11px] text-slate-400">{table.name}</span>}
        {cornerOf && <span className="ml-auto truncate text-[11px] text-slate-400">{cornerOf.label || "untitled region"}</span>}
      </div>

      {t.type === "regionPoint" && cornerOf ? (
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500">Corner {t.index + 1} of {cornerOf.points.length}</p>
          <Button
            variant="danger" size="sm" className="w-full" disabled={readOnly || cornerOf.points.length <= MIN_REGION_POINTS}
            onClick={act(() => st.deleteRegionPoint(cornerOf.id, t.index))}
          >Delete corner</Button>
          {cornerOf.points.length <= MIN_REGION_POINTS && <p className="text-xs text-slate-400">A region needs at least {MIN_REGION_POINTS} corners.</p>}
        </div>
      ) : t.type === "canvas" ? (
        <Button
          variant="primary" size="sm" className="w-full" disabled={readOnly}
          onClick={act(() => { const id = st.addTable(t.x, t.y); st.select({ type: "table", id }); })}
        >+ New table here</Button>
      ) : (
        <fieldset disabled={readOnly} className="space-y-2">
          {table && t.type === "table" && (
            <>
              <Field label="Name">
                <TextInput className="mono" value={table.name} onChange={(e) => st.updateTable(table.id, { name: e.target.value })} autoFocus />
              </Field>
              <Field label="Short description">
                <TextInput value={table.shortDescription} onChange={(e) => st.updateTable(table.id, { shortDescription: e.target.value })} />
              </Field>
              <Field label="Detailed description">
                <TextArea rows={2} value={table.description} onChange={(e) => st.updateTable(table.id, { description: e.target.value })} />
              </Field>
              <Field label="Colour">
                <ColorPicker value={table.color} onChange={(color) => st.updateTable(table.id, { color })} />
              </Field>
              <Field label="Table group">
                <SelectInput
                  value={table.groupId ?? ""}
                  onChange={(e) => st.setTableGroup(table.id, e.target.value || null)}
                  aria-label="Table group"
                >
                  <option value="">— none —</option>
                  {data.tableGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </SelectInput>
                {data.tableGroups.length === 0 && (
                  <p className="mt-1 text-[11px] text-slate-400">No table groups yet — make one in the Properties panel.</p>
                )}
              </Field>
              <div className="flex gap-1 border-t border-slate-200 pt-2">
                <Button size="sm" onClick={act(() => st.duplicateTable(table.id))} title="A copy of this table beside it (no relationships or dummy rows)">Duplicate</Button>
                <Button
                  variant="danger" size="sm" className="ml-auto"
                  onClick={confirmed(`Delete the table “${table.name}”? Its relationships go with it.`, () => st.deleteTable(table.id))}
                >Delete</Button>
              </div>
            </>
          )}

          {table && column && (
            <>
              <Field label="Name">
                <TextInput className="mono" value={column.name} onChange={(e) => st.updateColumn(table.id, column.id, { name: e.target.value })} autoFocus />
              </Field>
              <Field label="Type">
                <TextInput className="mono" value={column.dataType} onChange={(e) => st.updateColumn(table.id, column.id, { dataType: e.target.value })} />
              </Field>
              <Field label="Description">
                <TextArea rows={2} value={column.description} onChange={(e) => st.updateColumn(table.id, column.id, { description: e.target.value })} />
              </Field>
              <div className="flex gap-1 border-t border-slate-200 pt-2">
                <Button size="sm" onClick={act(() => st.duplicateColumn(table.id, column.id))} title={`Adds “${column.name}_copy” right after this column`}>Duplicate</Button>
                <Button variant="danger" size="sm" className="ml-auto" onClick={act(() => st.deleteColumn(table.id, column.id))}>Delete</Button>
              </div>
            </>
          )}

          {table && group && (
            <>
              <Field label="Name">
                <TextInput value={group.name} onChange={(e) => st.updateGroup(table.id, group.id, { name: e.target.value })} autoFocus />
              </Field>
              <Field label="Description">
                <TextArea rows={2} value={group.description} onChange={(e) => st.updateGroup(table.id, group.id, { description: e.target.value })} />
              </Field>
              <div className="flex gap-1 border-t border-slate-200 pt-2">
                <Button size="sm" onClick={act(() => st.duplicateGroup(table.id, group.id))} title="A copy of the group and everything in it">Duplicate</Button>
                <Button
                  variant="danger" size="sm" className="ml-auto" title="The columns in it are kept, one level up"
                  onClick={act(() => st.deleteGroup(table.id, group.id))}
                >Delete</Button>
              </div>
            </>
          )}

          {region && (
            <>
              {t.type === "region" && t.at && (
                <Button
                  size="sm" className="w-full" title="Adds a corner where you right-clicked, in the nearest edge of the outline"
                  onClick={act(() => { st.addRegionPointAt(region.id, t.at!); st.select({ type: "region", id: region.id }); })}
                >＋ Add corner here</Button>
              )}
              <Field label="Label">
                <TextInput value={region.label} onChange={(e) => st.updateRegion(region.id, { label: e.target.value })} autoFocus={!(t.type === "region" && t.at)} />
              </Field>
              <Field label="Description">
                <TextArea rows={2} value={region.description} onChange={(e) => st.updateRegion(region.id, { description: e.target.value })} />
                <div className="mt-1.5">
                  <Checkbox
                    label="Show it on the diagram"
                    checked={region.showDescription}
                    onChange={(e) => st.updateRegion(region.id, { showDescription: e.target.checked })}
                  />
                </div>
              </Field>
              <Field label="Colour">
                <ColorPicker value={region.color} onChange={(color) => st.updateRegion(region.id, { color })} />
              </Field>
              <div className="flex gap-1 border-t border-slate-200 pt-2">
                <Button
                  variant="danger" size="sm" className="ml-auto"
                  onClick={confirmed(`Delete the region${region.label ? ` “${region.label}”` : ""}? The tables inside it are not touched.`, () => st.deleteRegion(region.id))}
                >Delete</Button>
              </div>
            </>
          )}
        </fieldset>
      )}
    </PointerPopover>
  );
}
