"use client";
import { useEditor, useReadOnly } from "@/store/editorStore";
import { IconButton } from "../atoms/IconButton";
import { findColumn, findGroup, findScenarioGroup, scenarioParentGroup } from "@/domain/model";
import { ColumnPropertiesPanel } from "./ColumnPropertiesPanel";
import { GroupPropertiesPanel } from "./GroupPropertiesPanel";
import { MultiTablePanel } from "./MultiTablePanel";
import { RegionPropertiesPanel } from "./RegionPropertiesPanel";
import { RelationshipPanel } from "./RelationshipPanel";
import { ScenarioGroupPropertiesPanel, scenarioGroupLabel } from "./ScenarioGroupPropertiesPanel";
import { ScenarioPropertiesPanel } from "./ScenarioPropertiesPanel";
import { Button } from "../atoms/Button";
import { SimTablePanel } from "./SimTablePanel";
import { TablePropertiesPanel } from "./TablePropertiesPanel";

export function SidePanel() {
  const selection = useEditor((s) => s.selection);
  const data = useEditor((s) => s.data);
  const open = useEditor((s) => s.panelOpen);
  const viewing = useEditor((s) => s.viewing);
  // Read-only (View mode or an old version): every field shows, none can be changed.
  const readOnly = useReadOnly();
  const simulating = useEditor((s) => s.simulation.status !== "off");
  const select = useEditor.getState().select;
  if (!open) return null;
  // While the simulation is on, the panel shows the selected table's rows (the SQL panel is a separate panel).
  if (simulating) return <SimTablePanel />;

  const table = selection?.type === "table" ? data.tables.find((t) => t.id === selection.id) : undefined;
  const multi = selection?.type === "tables" ? data.tables.filter((t) => selection.ids.includes(t.id)) : [];
  const partTable = selection?.type === "column" || selection?.type === "group" ? data.tables.find((t) => t.id === selection.tableId) : undefined;
  const column = selection?.type === "column" ? findColumn(partTable, selection.id) : undefined;
  const group = selection?.type === "group" ? findGroup(partTable, selection.id) : undefined;
  const rel = selection?.type === "relationship" ? data.relationships.find((r) => r.id === selection.id) : undefined;
  const region = selection?.type === "region" ? data.regions.find((r) => r.id === selection.id) : undefined;
  const scenario = selection?.type === "scenario" ? data.scenarios.find((x) => x.id === selection.id) : undefined;
  const scenarioGroup = selection?.type === "scenarioGroup" ? findScenarioGroup(data, selection.id) : undefined;
  const scenarios = [...(data.scenarios ?? [])].sort((a, b) => a.number - b.number);

  return (
    <aside aria-label="Properties panel" className="scroll-thin w-80 max-w-[45vw] shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-3 xl:w-96">
      <div className="mb-3 flex items-center border-b border-slate-200 pb-2">
        <h2 className="text-sm font-bold">Properties</h2>
        <IconButton className="ml-auto" onClick={() => useEditor.getState().setPanelOpen(false)} title="Hide Properties panel (Ctrl/⌘+B)" aria-label="Hide Properties panel">✕</IconButton>
      </div>
      {viewing && (table || rel || region || column || group || scenario || scenarioGroup || multi.length > 1) && (
        <p className="mb-3 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">Version {viewing.version} is read-only.</p>
      )}
      {!viewing && readOnly && (table || rel || region || column || group || scenario || scenarioGroup || multi.length > 1) && (
        <p className="mb-3 rounded bg-slate-100 px-2 py-1.5 text-xs text-slate-600">View mode: switch to <b>Edit</b> in the top bar to change things.</p>
      )}
      {multi.length > 1 ? (
        <fieldset disabled={readOnly} className="contents"><MultiTablePanel tables={multi} /></fieldset>
      ) : table ? (
        // A disabled fieldset disables every input and button inside it.
        <fieldset disabled={readOnly} className="contents"><TablePropertiesPanel key={table.id} table={table} /></fieldset>
      ) : partTable && column ? (
        <fieldset disabled={readOnly} className="contents"><ColumnPropertiesPanel key={column.id} table={partTable} column={column} /></fieldset>
      ) : partTable && group ? (
        <fieldset disabled={readOnly} className="contents"><GroupPropertiesPanel key={group.id} table={partTable} group={group} /></fieldset>
      ) : rel ? (
        <fieldset disabled={readOnly} className="contents"><RelationshipPanel key={rel.id} rel={rel} /></fieldset>
      ) : region ? (
        <fieldset disabled={readOnly} className="contents"><RegionPropertiesPanel key={region.id} region={region} /></fieldset>
      ) : scenario ? (
        <fieldset disabled={readOnly} className="contents"><ScenarioPropertiesPanel key={scenario.id} sc={scenario} /></fieldset>
      ) : scenarioGroup ? (
        <fieldset disabled={readOnly} className="contents"><ScenarioGroupPropertiesPanel key={scenarioGroup.id} group={scenarioGroup} /></fieldset>
      ) : (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tables ({data.tables.length})</h3>
          <ul className="space-y-1">
            {data.tables.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => select({ type: "table", id: t.id })}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100"
                >
                  <span className="h-3 w-3 rounded-sm" style={{ background: t.color }} />
                  <span className="mono truncate">{t.name}</span>
                  {t.groupId && <span className="ml-auto truncate text-xs text-slate-400">{data.tableGroups.find((g) => g.id === t.groupId)?.name}</span>}
                </button>
              </li>
            ))}
          </ul>
          {data.regions.length > 0 && (
            <>
              <div className="mb-2 mt-5 flex items-center">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Regions ({data.regions.length})</h3>
                <Button
                  size="sm" className="ml-auto" disabled={readOnly}
                  onClick={() => { useEditor.getState().setActiveLayer("regions"); }}
                  title={readOnly ? "Switch to Edit mode to work on the region layer" : "Work on the region layer (it is raised above the tables)"}
                >Region layer</Button>
              </div>
              <ul className="space-y-1">
                {[...data.regions].reverse().map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => { useEditor.getState().setActiveLayer("regions"); select({ type: "region", id: r.id }); }}
                      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100"
                      title={r.description || undefined}
                    >
                      <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: r.color }} />
                      <span className={`truncate ${r.label ? "" : "italic text-slate-400"}`}>{r.label || "untitled region"}</span>
                      <span className="ml-auto shrink-0 text-xs text-slate-400">{r.points.length} corners</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mb-2 mt-5 flex items-center">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Scenarios ({scenarios.length})</h3>
            <Button
              size="sm" className="ml-auto" disabled={readOnly}
              onClick={() => { const id = useEditor.getState().addScenario(); select({ type: "scenario", id }); }}
            >+ Scenario</Button>
            <Button
              size="sm" className="ml-1" disabled={readOnly}
              onClick={() => { const id = useEditor.getState().addScenarioGroup(); select({ type: "scenarioGroup", id }); }}
            >+ Group</Button>
          </div>
          <ul className="space-y-1">
            {scenarios.map((sc) => (
              <li key={sc.id}>
                <button
                  type="button" onClick={() => select({ type: "scenario", id: sc.id })}
                  className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100"
                >
                  <span className="mono shrink-0 font-semibold text-emerald-800">#{sc.number}</span>
                  <span className={sc.name ? "" : "italic text-slate-400"}>{sc.name || "untitled"}</span>
                  {scenarioParentGroup(data, sc.id) && <span className="ml-auto truncate text-xs text-slate-400">{scenarioGroupLabel(data, sc.id)}</span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-slate-400">Select a table, a relationship line, a region or a scenario to edit it.</p>
        </div>
      )}
    </aside>
  );
}
