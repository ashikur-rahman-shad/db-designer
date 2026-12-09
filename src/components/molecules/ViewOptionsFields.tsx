"use client";
import { useState } from "react";
import { LOGICAL_PROPS, type LabelDirection } from "@/domain/types";
import { MAX_DIM_STRENGTH, MAX_GROUP_INDENT, MAX_REGION_LABEL_GAP, MAX_UNDO_LIMIT, MIN_GROUP_INDENT, type ViewOptions } from "@/domain/viewOptions";
import { Checkbox } from "../atoms/Checkbox";
import { SelectInput } from "../atoms/SelectInput";
import { TextInput } from "../atoms/TextInput";
import { ColorPicker } from "./ColorPicker";
import { Field } from "./Field";

/**
 * The software-wide diagram settings as a form (they apply to every diagram, never to one design).
 * Used by the home page Settings dialog and the diagram's Settings dialog. The undo limit is applied on blur / Enter.
 */
export function ViewOptionsFields({
  value, onChange, showViewMode = true,
}: {
  value: ViewOptions;
  onChange: (patch: Partial<ViewOptions>) => void;
  /** The full / logical switch: only inside an open diagram (diagrams always open in the logical view). */
  showViewMode?: boolean;
}) {
  // Edited as text and applied on blur / Enter: lowering the limit drops old steps, so it must not happen mid-typing.
  const [undoDraft, setUndoDraft] = useState<string | null>(null);
  const commitUndo = () => {
    if (undoDraft !== null && undoDraft.trim() !== "") onChange({ undoLimit: Number(undoDraft) });
    setUndoDraft(null);
  };
  return (
    <div className="space-y-4">
      {showViewMode && <Field label="Diagram view">
        <SelectInput value={value.viewMode} onChange={(e) => onChange({ viewMode: e.target.value as ViewOptions["viewMode"] })} aria-label="Diagram view">
          <option value="full">Full view (all columns)</option>
          <option value="logical">Logical view (logical columns only)</option>
        </SelectInput>
      </Field>}
      <Field label={`Line corner radius: ${value.cornerRadius}px`}>
        <input type="range" min={0} max={30} step={1} value={value.cornerRadius} onChange={(e) => onChange({ cornerRadius: Number(e.target.value) })} className="w-full accent-blue-600" />
      </Field>
      <Field label={`Line width: ${value.lineWidth}px`}>
        <input type="range" min={1} max={5} step={0.5} value={value.lineWidth} onChange={(e) => onChange({ lineWidth: Number(e.target.value) })} className="w-full accent-blue-600" />
      </Field>
      <Field label={`Line stub length: ${value.stubLength}px (distance before the first bend)`}>
        <input type="range" min={10} max={60} step={10} value={value.stubLength} onChange={(e) => onChange({ stubLength: Number(e.target.value) })} className="w-full accent-blue-600" />
      </Field>
      <Field label={`Group indent in the table view: ${value.groupIndent}px per level`}>
        <input
          type="range" min={MIN_GROUP_INDENT} max={MAX_GROUP_INDENT} step={2} value={value.groupIndent} aria-label="Group indent in the table view"
          onChange={(e) => onChange({ groupIndent: Number(e.target.value) })} className="w-full accent-blue-600"
        />
        <p className="mt-1 text-xs text-slate-500">How far the columns and sub-groups inside a column group are moved to the right.</p>
      </Field>
      <Field label={`Gap between a region's label and its outline: ${value.regionLabelGap}px`}>
        <input
          type="range" min={0} max={MAX_REGION_LABEL_GAP} step={2} value={value.regionLabelGap} aria-label="Gap between a region's label and its outline"
          onChange={(e) => onChange({ regionLabelGap: Number(e.target.value) })} className="w-full accent-blue-600"
        />
        <p className="mt-1 text-xs text-slate-500">
          A label dragged onto a region&apos;s outline is held this far clear of it, inside the region or outside it — it is
          never drawn across the border.
        </p>
      </Field>
      <Field label={`Dimming strength: ${Math.round(value.dimStrength * 100)}%`}>
        <input
          type="range" min={0} max={MAX_DIM_STRENGTH} step={0.02} value={value.dimStrength} aria-label="Dimming strength"
          disabled={!value.dimOnSelect}
          onChange={(e) => onChange({ dimStrength: Number(e.target.value) })}
          className="w-full accent-blue-600 disabled:opacity-40"
        />
        <p className="mt-1 text-xs text-slate-500">
          How much the rest of the canvas is pushed back around what you select. It stops at {Math.round(MAX_DIM_STRENGTH * 100)}%,
          so the diagram underneath stays readable. A step clicked in the Scenarios panel always dims the rest, whether or
          not the box above is ticked.
        </p>
      </Field>
      <Field label="Line color">
        <input type="color" value={value.lineColor} onChange={(e) => onChange({ lineColor: e.target.value })} className="h-8 w-14 cursor-pointer rounded border border-slate-300" />
      </Field>
      <Field label="Default color for new tables">
        <ColorPicker value={value.defaultTableColor} onChange={(c) => onChange({ defaultTableColor: c })} />
      </Field>
      <Field label="Undo history (steps)">
        <div className="flex items-center gap-2">
          <TextInput
            type="number" min={0} max={MAX_UNDO_LIMIT} step={1} value={undoDraft ?? value.undoLimit} aria-label="Number of undo steps"
            onChange={(e) => setUndoDraft(e.target.value)} onBlur={commitUndo} onKeyDown={(e) => e.key === "Enter" && commitUndo()}
            className="!w-24"
          />
          <span className="text-xs text-slate-500">0 turns undo / redo off (max {MAX_UNDO_LIMIT}).</span>
        </div>
      </Field>
      <Field label="Relationship labels read">
        <SelectInput value={value.labelDirection} onChange={(e) => onChange({ labelDirection: e.target.value as LabelDirection })}>
          <option value="parent-to-child">Parent to child:  parent |label&gt; child</option>
          <option value="child-to-parent">Child to parent:  parent &lt;label| child</option>
        </SelectInput>
        <p className="mt-1 text-xs text-slate-500">Which way the pointed end of each label faces. Individual relationships can override it.</p>
      </Field>
      <div className="space-y-2">
        <Checkbox label="Hide groups (show columns without groups)" checked={value.hideGroups} onChange={(e) => onChange({ hideGroups: e.target.checked })} />
        <Checkbox label="Show grid" checked={value.showGrid} onChange={(e) => onChange({ showGrid: e.target.checked })} />
        <Checkbox
          label="Dim the rest of the canvas when you select something on the diagram"
          checked={value.dimOnSelect}
          onChange={(e) => onChange({ dimOnSelect: e.target.checked })}
        />
        <Checkbox label="Show cardinality markers (crow’s foot)" checked={value.showMarkers} onChange={(e) => onChange({ showMarkers: e.target.checked })} />
        <Checkbox label="Show column attributes (not null, unique, enum…)" checked={value.showAttributes} onChange={(e) => onChange({ showAttributes: e.target.checked })} />
        <Checkbox label="Show descriptions" checked={value.showDescriptions} onChange={(e) => onChange({ showDescriptions: e.target.checked })} />
        <Checkbox label="Show line annotations" checked={value.showLabels} onChange={(e) => onChange({ showLabels: e.target.checked })} />
        <Checkbox label="Open the Properties panel in the designer" checked={value.panelOpen} onChange={(e) => onChange({ panelOpen: e.target.checked })} />
        <Checkbox label="Open the Scenarios panel in the designer" checked={value.scenarioPanelOpen} onChange={(e) => onChange({ scenarioPanelOpen: e.target.checked })} />
        <Checkbox label="Animations (e.g. the canvas glides to a table brought into view)" checked={value.animations} onChange={(e) => onChange({ animations: e.target.checked })} />
      </div>
      <div className="rounded-md border border-slate-200 p-3">
        <h3 className="text-sm font-semibold">Mandatory logical column properties</h3>
        <p className="mb-2 mt-0.5 text-xs text-slate-500">
          In the logical view, columns with any of these properties always appear, even if the column&apos;s own
          “Logical” flag is off.
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {LOGICAL_PROPS.map((p) => (
            <Checkbox
              key={p.key}
              label={<span title={p.title}>{p.label}</span>}
              checked={value.logicalMandatory.includes(p.key)}
              onChange={(e) =>
                onChange({ logicalMandatory: e.target.checked ? [...value.logicalMandatory, p.key] : value.logicalMandatory.filter((k) => k !== p.key) })
              }
            />
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-400">Tables and regions snap to the 40px grid squares shown on the canvas; lines are always orthogonal.</p>
    </div>
  );
}
