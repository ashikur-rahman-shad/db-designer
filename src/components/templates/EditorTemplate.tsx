"use client";
import { useEffect, useLayoutEffect, useState } from "react";
import type { Access, SessionUser } from "@/domain/access";
import type { Design, VersionInfo, ViewingVersion } from "@/domain/types";
import { normalizeViewOptions, sameViewOptions, type ViewOptions } from "@/domain/viewOptions";
import { hasUnsavedChanges, saveNow, scheduleSave } from "@/lib/designApi";
import { saveViewOptions } from "@/lib/viewOptionsApi";
import { useEditor } from "@/store/editorStore";
import { Canvas } from "../organisms/Canvas";
import { MenuBar } from "../organisms/MenuBar";
import { ScenarioPanel } from "../organisms/ScenarioPanel";
import { SidePanel } from "../organisms/SidePanel";
import { SimulationDataView } from "../organisms/SimulationDataView";
import { SqlPanel } from "../organisms/SqlPanel";
import { TableDetailPanel } from "../organisms/TableDetailPanel";

const currentViewOptions = (): ViewOptions => {
  const s = useEditor.getState();
  return normalizeViewOptions({ ...s.settings, panelOpen: s.panelOpen, scenarioPanelOpen: s.scenarioPanelOpen, undoLimit: s.undoLimit });
};

export function EditorTemplate({
  design, versionInfo, viewing, viewOptions, access = "owner", links, user = null, owner,
}: {
  design: Design;
  versionInfo: VersionInfo;
  viewing?: ViewingVersion;
  viewOptions: ViewOptions;
  /** What the user may do: "view" opens the design read-only (no Edit, no Simulate, nothing saved). */
  access?: Access;
  /** The design's own address and the folder the back arrow goes to. */
  links?: { self: string; back: string };
  /** The logged-in user (null = a visitor following a public link). */
  user?: SessionUser | null;
  /** Whose design it is. */
  owner?: { id: number; name: string };
}) {
  // Hydrate the (global) store before the first paint. Children only render once it holds this
  // design, so they never see stale data, and nothing is written to the store during render.
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    // The application-wide diagram settings (never taken from the design).
    useEditor.getState().load(design, versionInfo, viewing, viewOptions);
    useEditor.getState().setAccess(access, links ?? { self: `/designs/${design.id}`, back: "/" });
    // Restore this diagram's pan / zoom (kept per diagram in this browser), so a reload never moves the view.
    try {
      const v = JSON.parse(localStorage.getItem(`dbd.view.${design.id}`) ?? "null");
      const ok = v && [v.x, v.y, v.zoom].every((n: unknown) => typeof n === "number" && Number.isFinite(n));
      useEditor.getState().setView(ok ? { x: v.x, y: v.y, zoom: v.zoom } : { x: 40, y: 40, zoom: 1 });
    } catch { useEditor.getState().setView({ x: 40, y: 40, zoom: 1 }); }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const viewingNow = useEditor((s) => s.viewing);
  const simulating = useEditor((s) => s.simulation.status !== "off");

  // Autosave runs in the background: a store subscription (no React re-render per edit) asks for a save,
  // and lib/designApi keeps it to one request at a time with the latest state.
  useEffect(() => {
    const unsub = useEditor.subscribe((s, prev) => { if (s.rev !== prev.rev && s.rev !== 0) scheduleSave(); });
    const onHide = () => { if (document.visibilityState === "hidden" && hasUnsavedChanges()) void saveNow(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { unsub(); document.removeEventListener("visibilitychange", onHide); };
  }, []);

  // Remember the pan / zoom of this diagram (debounced; storage failures are ignored).
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const write = () => { try { const s = useEditor.getState(); localStorage.setItem(`dbd.view.${s.id}`, JSON.stringify(s.view)); } catch { /* private mode etc. */ } };
    const unsub = useEditor.subscribe((s, prev) => {
      if (s.view === prev.view || !s.id) return;
      clearTimeout(t);
      t = setTimeout(write, 250);
    });
    return () => { unsub(); if (t !== undefined) { clearTimeout(t); write(); } };
  }, []);

  // Diagram settings (grid, view mode, line style, panels, ...) are saved per user for every diagram (not for visitors).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      if (user) void saveViewOptions(currentViewOptions());
    };
    const unsub = useEditor.subscribe((s, prev) => {
      if (s.settings === prev.settings && s.panelOpen === prev.panelOpen && s.scenarioPanelOpen === prev.scenarioPanelOpen && s.undoLimit === prev.undoLimit) return;
      const now = currentViewOptions();
      const before = normalizeViewOptions({ ...prev.settings, panelOpen: prev.panelOpen, scenarioPanelOpen: prev.scenarioPanelOpen, undoLimit: prev.undoLimit });
      if (sameViewOptions(now, before)) return;
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(flush, 250);
    });
    // Ctrl/Cmd+B toggles the Properties panel (like VS Code's sidebar).
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        const s = useEditor.getState();
        // Ctrl/Cmd+Shift+B toggles the panel on the left (Scenarios, or SQL while simulating: one shown / hidden state).
        if (e.shiftKey) s.setScenarioPanelOpen(!s.scenarioPanelOpen);
        else s.setPanelOpen(!s.panelOpen);
      }
    };
    // Ctrl/Cmd+Z = undo, Ctrl/Cmd+Shift+Z or Ctrl+Y = redo (text fields and dialogs keep their own undo).
    const onUndo = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const redo = (k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey && !e.metaKey);
      if (!redo && !(k === "z" && !e.shiftKey)) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]") || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      if (redo) useEditor.getState().redo(); else useEditor.getState().undo();
    };
    window.addEventListener("keydown", onUndo);
    // Ctrl/Cmd+A selects every table (but never steals select-all from text fields or open dialogs).
    const onSelectAll = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "a") return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]") || document.querySelector("[role=dialog]")) return;
      // Select-all belongs to the tables layer; on the region layer there is nothing for it to select.
      if (useEditor.getState().activeLayer !== "tables") return;
      e.preventDefault();
      useEditor.getState().selectAllTables();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onSelectAll);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keydown", onSelectAll); window.removeEventListener("keydown", onUndo); unsub(); flush(); };
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  if (!ready) return <div className="flex h-screen items-center justify-center text-sm text-slate-400">Loading designer…</div>;

  return (
    <div className="flex h-screen flex-col">
      <MenuBar user={user} owner={owner} />
      {viewingNow && (
        <div className="flex shrink-0 items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-800">
          <b>Viewing version {viewingNow.version}</b>
          <span>saved {new Date(viewingNow.createdAt).toLocaleString()}</span>
          {viewingNow.note && <span className="truncate">· “{viewingNow.note}”</span>}
          <span className="ml-auto">Read-only — nothing you do here is saved. The latest design is unchanged.</span>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {/* The left panel: the SQL panel while the simulation is on, the Scenarios panel otherwise. */}
        {simulating ? <SqlPanel /> : <ScenarioPanel />}
        {/* The table view covers the canvas only: the header above and the Properties panel beside it stay usable. */}
        <div className="relative flex min-w-0 flex-1">
          <Canvas />
          {/* An opened table shows its simulation rows while the simulation is on, its table view otherwise. */}
          {simulating ? <SimulationDataView /> : <TableDetailPanel />}
        </div>
        <SidePanel />
      </div>
    </div>
  );
}
