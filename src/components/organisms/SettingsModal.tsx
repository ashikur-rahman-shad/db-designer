"use client";
import { useMemo } from "react";
import { normalizeViewOptions, pickViewSettings, type ViewOptions } from "@/domain/viewOptions";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Modal } from "../molecules/Modal";
import { ViewOptionsFields } from "../molecules/ViewOptionsFields";

/** Diagram settings are software-wide: changing them here changes every diagram (saved in the database, not in this design). */
export function SettingsModal({ onClose }: { onClose: () => void }) {
  const settings = useEditor((st) => st.settings);
  const panelOpen = useEditor((st) => st.panelOpen);
  const scenarioPanelOpen = useEditor((st) => st.scenarioPanelOpen);
  const undoLimit = useEditor((st) => st.undoLimit);
  const value = useMemo(
    () => normalizeViewOptions({ ...settings, panelOpen, scenarioPanelOpen, undoLimit }),
    [settings, panelOpen, scenarioPanelOpen, undoLimit],
  );
  const change = (patch: Partial<ViewOptions>) => {
    const st = useEditor.getState();
    if (patch.undoLimit !== undefined) st.setUndoLimit(patch.undoLimit);
    if (patch.panelOpen !== undefined) st.setPanelOpen(patch.panelOpen);
    if (patch.scenarioPanelOpen !== undefined) st.setScenarioPanelOpen(patch.scenarioPanelOpen);
    const s = pickViewSettings(patch);
    if (Object.keys(s).length) st.updateSettings(s);
  };
  return (
    <Modal title="Diagram settings" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="mb-4 text-sm text-slate-600">These settings apply to <b>every diagram</b> and are saved in the application, never in a design.</p>
      <ViewOptionsFields value={value} onChange={change} />
    </Modal>
  );
}
