"use client";
import { scenarioGroupPath, scenarioGroups, scenarioGroupTree, scenarioParentGroup } from "@/domain/model";
import type { DesignData, ScenarioGroup } from "@/domain/types";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Chip } from "../atoms/Chip";
import { SelectInput } from "../atoms/SelectInput";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { Field } from "../molecules/Field";

/** `<option>`s for every scenario group, in tree order and indented by nesting depth; groups in `exclude` are left out. */
export function ScenarioGroupOptions({ data, exclude }: { data: DesignData; exclude?: Set<string> }) {
  return scenarioGroupTree(data)
    .filter(({ group }) => !exclude?.has(group.id))
    .map(({ group, depth }) => (
      <option key={group.id} value={group.id}>{"  ".repeat(depth)}{depth > 0 ? "└ " : ""}{group.name || "untitled group"}</option>
    ));
}

/** The groups a scenario (or group) is in, e.g. "Sales › Checkout" (a group's own name included). */
export const scenarioGroupLabel = (data: DesignData, id: string) =>
  scenarioGroupPath(data, id).map((g) => g.name || "untitled group").join(" › ");

/**
 * Properties panel for a scenario group: its title, description, the group it is in, and what it holds. Groups
 * work like column groups: they hold an ordered list of scenarios and sub-groups, rearranged by dragging in the
 * Scenarios panel.
 */
export function ScenarioGroupPropertiesPanel({ group }: { group: ScenarioGroup }) {
  const data = useEditor((s) => s.data);
  const st = useEditor.getState();
  const parent = scenarioParentGroup(data, group.id);
  // A group cannot go into itself or one of its own sub-groups.
  const ownSubtree = new Set([group.id, ...scenarioGroups(group.items).map((g) => g.id)]);
  const byId = new Map(data.scenarios.map((s) => [s.id, s]));

  return (
    <div className="space-y-3">
      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-semibold text-slate-700">Scenario group</span>
      <Field label="Title">
        <TextInput value={group.name} onChange={(e) => st.updateScenarioGroup(group.id, { name: e.target.value })} placeholder="e.g. Customer onboarding" autoFocus={!group.name} />
      </Field>
      <Field label="Description">
        <TextArea rows={4} value={group.description} onChange={(e) => st.updateScenarioGroup(group.id, { description: e.target.value })} placeholder="What do these scenarios have in common?" />
      </Field>
      <Field label="Inside group">
        <div className="flex gap-1">
          <SelectInput
            value={parent?.id ?? ""} aria-label="Parent scenario group"
            onChange={(e) => st.moveScenarioNode(group.id, e.target.value || null, null)}
          >
            <option value="">— none (top level) —</option>
            <ScenarioGroupOptions data={data} exclude={ownSubtree} />
          </SelectInput>
          {parent && <Button size="sm" onClick={() => st.select({ type: "scenarioGroup", id: parent.id })} title="Edit the parent group">Edit</Button>}
        </div>
      </Field>
      <Field label={`Contents (${group.items.length})`}>
        {group.items.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {group.items.map((n) => {
              if (n.kind === "group") {
                return (
                  <Chip key={n.id} on onClick={() => st.select({ type: "scenarioGroup", id: n.id })} className="!text-xs !font-normal" title="Edit this sub-group">
                    ▸ {n.name || "untitled group"}
                  </Chip>
                );
              }
              const sc = byId.get(n.id);
              return sc && (
                <Chip key={n.id} on onClick={() => st.select({ type: "scenario", id: sc.id })} className="!text-xs !font-normal" title="Edit this scenario">
                  <span className="mono font-semibold">#{sc.number}</span> {sc.name || "untitled"}
                </Chip>
              );
            })}
          </div>
        ) : (
          <p className="text-xs italic text-slate-400">Empty.</p>
        )}
        <div className="mt-1.5 flex flex-wrap gap-1">
          <Button size="sm" onClick={() => { const id = st.addScenario(group.id); st.select({ type: "scenario", id }); }} title="Add a scenario at the end of this group">＋ Scenario</Button>
          <Button size="sm" onClick={() => { const id = st.addScenarioGroup(group.id); st.select({ type: "scenarioGroup", id }); }} title="Add a group at the end of this one">＋ Sub-group</Button>
        </div>
        <p className="mt-1 text-xs text-slate-400">Drag scenarios and groups in the Scenarios panel to reorder them or move them in / out of groups.</p>
      </Field>
      <div className="border-t border-slate-200 pt-3">
        <Button
          variant="danger" size="sm"
          onClick={() => confirm(`Delete the group${group.name ? ` “${group.name}”` : ""}? Its scenarios and sub-groups are kept, in its place.`) && st.deleteScenarioGroup(group.id)}
        >Delete group</Button>
      </div>
    </div>
  );
}
