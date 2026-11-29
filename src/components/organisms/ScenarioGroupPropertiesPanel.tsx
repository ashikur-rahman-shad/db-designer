"use client";
import type { ScenarioGroup } from "@/domain/types";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Chip } from "../atoms/Chip";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { Field } from "../molecules/Field";

/** Properties panel for a scenario group: its title, description and which scenarios it holds. */
export function ScenarioGroupPropertiesPanel({ group }: { group: ScenarioGroup }) {
  const data = useEditor((s) => s.data);
  const st = useEditor.getState();
  const scenarios = [...data.scenarios].sort((a, b) => a.number - b.number);
  const members = scenarios.filter((s) => s.groupId === group.id);

  return (
    <div className="space-y-3">
      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-semibold text-slate-700">Scenario group</span>
      <Field label="Title">
        <TextInput value={group.name} onChange={(e) => st.updateScenarioGroup(group.id, { name: e.target.value })} placeholder="e.g. Customer onboarding" autoFocus={!group.name} />
      </Field>
      <Field label="Description">
        <TextArea rows={4} value={group.description} onChange={(e) => st.updateScenarioGroup(group.id, { description: e.target.value })} placeholder="What do these scenarios have in common?" />
      </Field>
      <Field label={`Scenarios (${members.length})`}>
        {scenarios.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {scenarios.map((sc) => {
              const on = sc.groupId === group.id;
              const other = !on && sc.groupId ? data.scenarioGroups.find((g) => g.id === sc.groupId) : undefined;
              return (
                <Chip
                  key={sc.id} on={on}
                  onClick={() => st.updateScenario(sc.id, { groupId: on ? null : group.id })}
                  className="!text-xs !font-normal"
                  title={`${sc.name || "untitled"}${other ? ` — now in “${other.name || "untitled group"}”; clicking moves it here` : ""}`}
                ><span className="mono font-semibold">#{sc.number}</span> {sc.name || "untitled"}{other ? " ↪" : ""}</Chip>
              );
            })}
          </div>
        ) : (
          <p className="text-xs italic text-slate-400">No scenarios yet.</p>
        )}
        <p className="mt-1 text-xs text-slate-400">A scenario belongs to at most one group. Click to add / remove.</p>
      </Field>
      <div className="border-t border-slate-200 pt-3">
        <Button
          variant="danger" size="sm"
          onClick={() => confirm(`Delete the group${group.name ? ` “${group.name}”` : ""}? Its scenarios are kept, ungrouped.`) && st.deleteScenarioGroup(group.id)}
        >Delete group</Button>
      </div>
    </div>
  );
}
