"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/domain/access";
import { downloadText, safeFileName } from "@/lib/download";
import { restoreVersion } from "@/lib/designApi";
import { startSimulation, stopSimulation } from "@/lib/simulationApi";
import { buildDrawioXml } from "@/lib/drawio";
import { buildSvg } from "@/lib/exportSvg";
import { exportJson } from "@/lib/json";
import { useEditor, useReadOnly } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { themeMenu } from "@/lib/themeMenu";
import { useTheme } from "@/lib/theme";
import { MenuDropdown, type MenuEntry } from "../molecules/MenuDropdown";
import { DesignInfoModal } from "./DesignInfoModal";
import { DataDictionaryModal } from "./DataDictionaryModal";
import { ExportSqlModal } from "./ExportSqlModal";
import { ImportModal } from "./ImportModal";
import { SaveVersionModal } from "./SaveVersionModal";
import { SettingsModal } from "./SettingsModal";
import { ShareModal } from "./ShareModal";
import { UserMenu } from "./UserMenu";
import { VersionHistoryModal } from "./VersionHistoryModal";

type Dialog = "info" | "import" | "sql" | "settings" | "save-version" | "history" | "dictionary" | "share" | null;

const STATUS = { saved: "Saved", dirty: "Unsaved changes…", saving: "Saving…", error: "Save failed — retrying" };

async function copyProtocol(name: "json" | "sql") {
  try {
    const res = await fetch(`/api/protocol/${name}`);
    if (!res.ok) throw new Error(String(res.status));
    await navigator.clipboard.writeText(await res.text());
  } catch {
    alert("Could not copy the protocol to the clipboard.");
  }
}

function exportSvg() {
  const s = useEditor.getState();
  const svg = buildSvg(s.data, s.settings);
  if (!svg) return alert("Nothing to export: the design has no tables and no regions.");
  downloadText(`${safeFileName(s.meta.name)}.svg`, svg, "image/svg+xml");
}

function exportDrawio() {
  const s = useEditor.getState();
  if (!s.data.tables.length) return alert("Nothing to export: the design has no tables.");
  downloadText(`${safeFileName(s.meta.name)}.drawio`, buildDrawioXml(s.meta, s.data, s.settings), "application/vnd.jgraph.mxfile");
}

async function copyDesignJson() {
  try {
    const s = useEditor.getState();
    await navigator.clipboard.writeText(exportJson(s.meta, s.data, s.settings));
  } catch {
    alert("Could not copy the JSON to the clipboard.");
  }
}

export function MenuBar({ user = null, owner }: { user?: SessionUser | null; /** Whose design it is (shown to others). */ owner?: { id: number; name: string } }) {
  // What the user may do here: view-only keeps the editor in View mode; only the owner shares.
  const access = useEditor((s) => s.access);
  const links = useEditor((s) => s.links);
  const viewOnly = access === "view";
  const meta = useEditor((s) => s.meta);
  const settings = useEditor((s) => s.settings);
  const saveStatus = useEditor((s) => s.saveStatus);
  const tableCount = useEditor((s) => s.data.tables.length);
  const panelOpen = useEditor((s) => s.panelOpen);
  const scenarioPanelOpen = useEditor((s) => s.scenarioPanelOpen);
  const versionInfo = useEditor((s) => s.versionInfo);
  const viewing = useEditor((s) => s.viewing);
  // The table view is open over the canvas.
  const detailOpen = useEditor((s) => s.detailTableId !== null);
  const simStatus = useEditor((s) => s.simulation.status);
  const search = useEditor((s) => s.search);
  const past = useEditor((s) => s.past.length);
  const future = useEditor((s) => s.future.length);
  const undoLimit = useEditor((s) => s.undoLimit);
  const mode = useEditor((s) => s.mode);
  // The canvas layer the pointer works on. Offered in Edit mode only (drawing regions is an edit).
  const regionLayer = useEditor((s) => s.activeLayer === "regions");
  const regionCount = useEditor((s) => s.data.regions.length);
  const readOnly = useReadOnly();
  const canUndo = !readOnly && undoLimit > 0 && past > 0;
  const canRedo = !readOnly && undoLimit > 0 && future > 0;
  // The mode shown in the switch: an old version can only be viewed.
  const shownMode = simStatus !== "off" ? "simulate" : viewing ? "view" : mode;
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const st = useEditor.getState();
  const [theme, setTheme] = useTheme();
  const close = () => setDialog(null);

  // Ctrl/Cmd+S = the "Save version" button (and stops the browser's own "save page" dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      const { viewing: v, versionInfo: vi, access: acc } = useEditor.getState();
      if (v || acc === "view" || !vi.changedSinceVersion) return; // an old version is read-only; nothing to save when unchanged
      setDialog((d) => (d === null ? "save-version" : d));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The narrow-screen search field takes focus when it opens.
  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);

  const modified = !viewing && versionInfo.latest > 0 && versionInfo.changedSinceVersion;
  const undoIcon = (flip: boolean) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
  const iconBtn = "hidden rounded p-1 lg:block text-slate-600 hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-30";

  const fileEntries: MenuEntry[] = [
      { label: "Design info…", disabled: readOnly, onClick: () => setDialog("info") },
      { type: "separator" },
      { label: "Save version…", disabled: !!viewing, onClick: () => setDialog("save-version") },
      { label: "Version history…", onClick: () => setDialog("history") },
      { type: "separator" },
      { label: "Import…", disabled: readOnly, onClick: () => setDialog("import") },
      {
        type: "submenu",
        label: "Export",
        items: [
          { label: "SQL…", onClick: () => setDialog("sql") },
          {
            type: "submenu",
            label: "JSON",
            items: [
              { label: "Download", onClick: () => { const s = useEditor.getState(); downloadText(`${safeFileName(s.meta.name)}.json`, exportJson(s.meta, s.data, s.settings), "application/json"); } },
              { label: "Copy", onClick: copyDesignJson },
            ],
          },
          { label: "SVG", onClick: exportSvg },
          { label: "Draw.io", onClick: exportDrawio },
        ],
      },
      {
        type: "submenu",
        label: "Copy protocol",
        items: [
          { label: "JSON", onClick: () => copyProtocol("json") },
          { label: "SQL", onClick: () => copyProtocol("sql") },
        ],
      },
      { type: "separator" },
      { label: "Data dictionary…", onClick: () => setDialog("dictionary") },
      { label: "Diagram settings…", onClick: () => setDialog("settings") },
    ];
  const editEntries: MenuEntry[] = [
      { label: `Undo${canUndo ? ` (${past} step${past === 1 ? "" : "s"})` : ""}`, disabled: !canUndo, onClick: () => st.undo() },
      { label: `Redo${canRedo ? ` (${future} step${future === 1 ? "" : "s"})` : ""}`, disabled: !canRedo, onClick: () => st.redo() },
    ];
  const viewEntries: MenuEntry[] = [
      { label: "Full view (all columns)", checked: settings.viewMode === "full", onClick: () => st.updateSettings({ viewMode: "full" }) },
      { label: "Logical view (logical columns only)", checked: settings.viewMode === "logical", onClick: () => st.updateSettings({ viewMode: "logical" }) },
      { type: "separator" },
      { label: "Collapse all groups", onClick: () => st.setAllColumnGroupsCollapsed(true) },
      { label: "Unfold all groups", onClick: () => st.setAllColumnGroupsCollapsed(false) },
      { type: "separator" },
      { label: "Hide groups (always on in logical view)", checked: settings.hideGroups || settings.viewMode === "logical", disabled: settings.viewMode === "logical", onClick: () => st.updateSettings({ hideGroups: !settings.hideGroups }) },
      { label: "Show grid", checked: settings.showGrid, onClick: () => st.updateSettings({ showGrid: !settings.showGrid }) },
      { label: "Dim the rest when you select something on the diagram", checked: settings.dimOnSelect, onClick: () => st.updateSettings({ dimOnSelect: !settings.dimOnSelect }) },
      { label: "Show column attributes (not null, unique, enum…)", checked: settings.showAttributes, onClick: () => st.updateSettings({ showAttributes: !settings.showAttributes }) },
      { label: "Show descriptions", checked: settings.showDescriptions, onClick: () => st.updateSettings({ showDescriptions: !settings.showDescriptions }) },
      { label: "Show line annotations", checked: settings.showLabels, onClick: () => st.updateSettings({ showLabels: !settings.showLabels }) },
      { label: "Show cardinality markers", checked: settings.showMarkers, onClick: () => st.updateSettings({ showMarkers: !settings.showMarkers }) },
      { type: "separator" },
      themeMenu(theme, setTheme),
    ];
  const searchField = (
      <div className="relative w-full">
        <svg className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          ref={searchRef}
          type="text"
          value={search}
          onChange={(e) => st.setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            if (search) st.setSearch("");
            else setSearchOpen(false);
          }}
          placeholder="Search tables, columns, lines…"
          aria-label="Search tables, columns and line labels (name, description, enum values, default)"
          title="Search tables, columns and line labels (name, description, enum values, default)"
          className="h-7 w-full rounded-md border border-slate-300 bg-slate-50 pl-8 pr-7 text-sm outline-none focus:border-blue-500 focus:bg-white"
        />
        {search && (
          <button type="button" onClick={() => st.setSearch("")} aria-label="Clear search" title="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-1 text-sm leading-none text-slate-400 hover:text-slate-700">✕</button>
        )}
      </div>
  );

  return (
    <header className="relative flex h-11 shrink-0 items-center gap-1 whitespace-nowrap border-b border-slate-200 bg-white px-2">
      {/* Always one row, and it must never overlap itself: every control is `shrink-0`, so the group holding them is
          `min-w-min` — squeezed below its own content, its children would spill out of it and across the controls
          beside them (which is what used to happen). The design name is the one thing that gives way: it truncates.

          What the bar gives up as it narrows, widest first:
            2xl  everything — the table count and the number of regions
            xl   the mode names (the mode you are *in* keeps its name at every width), "Regions", a longer design name
            xl   ... and the captions under the Scenarios / Properties icons
            lg   the inline search (below this an icon opens it over the bar), undo / redo (still in the Edit menu)
            md   File / Edit / View as separate menus (below this they fold into one ☰ menu)
          Below that the icons alone remain: every one of them has a title and an aria-label, and nothing is reachable
          only from the bar — the menus carry the same actions. */}
      <div className="flex min-w-min shrink items-center gap-1 xl:flex-1 xl:basis-0">
      {/* While the table view is open, "back" closes it and returns to the design (canvas) instead of leaving the editor. */}
      {detailOpen ? (
        <button type="button" onClick={() => { const s = useEditor.getState(); s.openDetail(null); }} className="shrink-0 rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100" title="Back to the design" aria-label="Back to the design">←</button>
      ) : (
        <Link href={links.back} className="shrink-0 rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100" title="Back to the folder" aria-label="Back to the folder">←</Link>
      )}
      {/* The left panel: Scenarios, or the SQL panel while the simulation is on (one shown / hidden state for both). */}
      {simStatus === "off" ? (
      <button
        type="button"
        onClick={() => st.setScenarioPanelOpen(!scenarioPanelOpen)}
        aria-pressed={scenarioPanelOpen}
        aria-label="Toggle Scenarios panel"
        title={`${scenarioPanelOpen ? "Hide" : "Show"} Scenarios panel (Ctrl/⌘+Shift+B)`}
        className="flex shrink-0 flex-col items-center rounded px-1 pb-0.5 pt-1 leading-none text-slate-500 hover:bg-slate-100 aria-pressed:text-slate-700"
      >
        <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <rect x="2" y="3" width="14" height="12" rx="1.5" />
          <path d="M6.5 3v12" />
          {scenarioPanelOpen && <rect x="2" y="3" width="4.5" height="12" fill="currentColor" stroke="none" opacity="0.35" />}
        </svg>
        <span className="mt-0.5 hidden text-[9px] font-medium xl:block">Scenarios</span>
      </button>
      ) : (
      <button
        type="button"
        onClick={() => st.setScenarioPanelOpen(!scenarioPanelOpen)}
        aria-pressed={scenarioPanelOpen}
        aria-label="Toggle SQL panel"
        title={`${scenarioPanelOpen ? "Hide" : "Show"} SQL panel (Ctrl/⌘+Shift+B)`}
        className="flex shrink-0 flex-col items-center rounded px-1 pb-0.5 pt-1 leading-none text-slate-500 hover:bg-slate-100 aria-pressed:text-emerald-700"
      >
        <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="3" width="14" height="12" rx="1.5" />
          <path d="M6.5 3v12M9 7.5l1.6 1.5L9 10.5M12 11h2" />
          {scenarioPanelOpen && <rect x="2" y="3" width="4.5" height="12" fill="currentColor" stroke="none" opacity="0.35" />}
        </svg>
        <span className="mt-0.5 hidden text-[9px] font-medium xl:block">SQL</span>
      </button>
      )}
      <button type="button" onClick={() => !readOnly && setDialog("info")} className="min-w-10 max-w-32 shrink truncate rounded px-1.5 py-1 text-sm font-semibold hover:bg-slate-100 xl:max-w-56" title={meta.name ? `${meta.name} — edit design info` : "Edit design info"}>
        {meta.name || "Untitled"}
      </button>
      <div className="flex shrink-0 md:hidden">
        <MenuDropdown
          ariaLabel="Menu"
          title="Menu"
          label={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>}
          entries={[
            { type: "submenu", label: "File", items: fileEntries },
            { type: "submenu", label: "Edit", items: editEntries },
            { type: "submenu", label: "View", items: viewEntries },
          ]}
        />
      </div>
      <div className="hidden shrink-0 items-center md:flex">
        <MenuDropdown label="File" entries={fileEntries} />
        <MenuDropdown label="Edit" entries={editEntries} />
        <MenuDropdown label="View" entries={viewEntries} />
      </div>
      <span className="mx-0.5 hidden h-5 w-px shrink-0 bg-slate-200 sm:block" />
      <button type="button" onClick={() => st.undo()} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl/⌘+Z)" className={iconBtn}>{undoIcon(false)}</button>
      <button type="button" onClick={() => st.redo()} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl/⌘+Shift+Z)" className={iconBtn}>{undoIcon(true)}</button>
      </div>
      {/* Inline search (md+): fills the gap between the side groups, up to 18rem. */}
      <div className="hidden min-w-28 flex-1 justify-center px-1 lg:flex xl:flex-none">
        <div className="w-full max-w-72 xl:w-72">{searchField}</div>
      </div>
      <div className="ml-auto flex shrink-0 items-center justify-end gap-1 xl:ml-0 xl:min-w-max xl:flex-1 xl:basis-0">
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        aria-label="Search"
        title={search ? `Search: “${search}”` : "Search tables, columns, lines"}
        className={`relative shrink-0 rounded p-1.5 hover:bg-slate-100 lg:hidden ${search ? "text-blue-600" : "text-slate-500"}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        {search && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-blue-600" />}
      </button>
      {/* The region layer: its own control beside the mode switch, because it changes what the pointer does rather than
          what may be changed. Edit mode only — leaving Edit puts the pointer back on the tables layer. */}
      {shownMode === "edit" && (
        <button
          type="button"
          onClick={() => st.setActiveLayer(regionLayer ? "tables" : "regions")}
          aria-pressed={regionLayer}
          aria-label="Region layer"
          title={regionLayer
            ? "Back to the tables layer (regions go behind the tables again)"
            : "Region layer: draw areas over the diagram. Drag on empty canvas to start one, click to drop each corner, Enter closes it, Esc cancels."}
          className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1.5 text-xs font-medium transition-colors lg:px-2.5 lg:py-1 ${
            regionLayer ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          }`}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9l6-5 9 3-1.5 9L8 20Z" />
          </svg>
          <span className="hidden xl:inline">Regions</span>
          {regionCount > 0 && <span className={`hidden 2xl:inline ${regionLayer ? "text-slate-300" : "text-slate-400"}`}>({regionCount})</span>}
        </button>
      )}
      {/* Mode switch. Edit: change the design. View: look only (nothing can be edited, moved or dragged). Simulate: a
          SQLite database built from the design and its dummy data (run SQL, browse rows); the design is read-only. */}
      <div role="radiogroup" aria-label="Mode" className="flex shrink-0 items-center rounded-full bg-slate-100 p-0.5 text-xs font-medium">
        {([
          { key: "edit", label: "Edit", icon: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />,
            title: viewOnly ? "You can only view this design (shared with you view-only)" : viewing ? "An old version is read-only" : "Edit mode: change tables, columns, relationships, dummy data and scenarios",
            disabled: viewOnly || !!viewing || simStatus === "starting", on: "bg-white text-slate-800 shadow-sm" },
          { key: "view", label: "View", icon: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
            title: "View mode: look at the design without changing anything (no editing, moving or dragging)",
            disabled: simStatus === "starting", on: "bg-white text-slate-800 shadow-sm" },
          { key: "simulate", label: simStatus === "starting" ? "Starting…" : "Simulate",
            icon: <><ellipse cx="10" cy="5" rx="7" ry="2.6" /><path d="M3 5v12c0 1.4 3.1 2.6 7 2.6M17 5v5M3 11c0 1.4 3.1 2.6 7 2.6" /><path d="M15 13.5v7l6-3.5Z" fill="currentColor" /></>,
            title: viewOnly ? "The simulation needs edit access to this design" : viewing ? "The simulation works on the latest design, not on an old version" : "Simulate mode: a SQLite database built from this design and its dummy data — run SQL, browse and add rows (the design itself is read-only). The database is kept until the schema changes.",
            disabled: viewOnly || !!viewing || simStatus === "starting", on: "bg-emerald-600 text-white shadow-sm" },
        ] as const).map((m) => (
          <button
            key={m.key} type="button" role="radio" aria-checked={shownMode === m.key} disabled={m.disabled} title={m.title}
            onClick={() => {
              if (m.key === shownMode) return;
              if (m.key === "simulate") { void startSimulation(); return; }
              if (simStatus === "on") stopSimulation();
              st.setMode(m.key);
            }}
            className={`flex items-center gap-1 rounded-full px-2 py-1 transition-colors disabled:cursor-not-allowed lg:px-2.5 ${shownMode === m.key ? m.on : "text-slate-500 enabled:hover:text-slate-700 disabled:opacity-50"} ${m.key === "simulate" && simStatus === "starting" ? "animate-pulse" : ""}`}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{m.icon}</svg>
            {/* Narrow: only the mode you are in says its name, so the switch still reads at a glance. */}
            <span className={shownMode === m.key ? "" : "hidden xl:inline"}>{m.label}</span>
          </button>
        ))}
      </div>
      <span className="hidden shrink-0 whitespace-nowrap px-1 text-xs text-slate-500 2xl:inline" title="Number of tables in this design">
        {tableCount} {tableCount === 1 ? "table" : "tables"}
      </span>
      <span
        className={`inline-flex shrink-0 p-1 ${saveStatus === "error" ? "text-red-600" : saveStatus === "saved" ? "text-emerald-600" : "text-slate-400"} ${saveStatus === "saving" ? "animate-pulse" : ""}`}
        title={STATUS[saveStatus]}
        role="status"
        aria-label={STATUS[saveStatus]}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.9 8.5 4.75 4.75 0 0 1 17.5 18Z" />
          {saveStatus === "saved" && <path d="m9 13 2.2 2.2L15.5 11" />}
          {(saveStatus === "dirty" || saveStatus === "saving") && <path d="M12 16v-5m0 0-2 2m2-2 2 2" />}
          {saveStatus === "error" && <path d="M12 10.5v3m0 2.2v.01" />}
        </svg>
      </span>
      <button
        type="button"
        onClick={() => setDialog("history")}
        title="Version history"
        className={`shrink-0 rounded px-2 py-1 text-xs ${viewing ? "bg-amber-100 font-semibold text-amber-800 hover:bg-amber-200" : "text-slate-600 hover:bg-slate-100"}`}
      >
        {viewing
          ? <>v{viewing.version}<span className="hidden sm:inline"> · viewing</span></>
          : versionInfo.latest
            ? `v${versionInfo.latest}`
            : <><span className="hidden md:inline">No versions</span><span className="md:hidden">v–</span></>}
        {modified && <span className="ml-1 text-amber-600" title="Changes since this version" aria-label="Modified">●</span>}
      </button>
      {viewing ? (
        <>
          <Button variant="primary" size="sm" onClick={() => router.push(links.self)} title="Back to the latest design">
            <span className="xl:hidden">Latest</span>
            <span className="hidden xl:inline">Jump to latest{versionInfo.latest ? ` (v${versionInfo.latest})` : ""}</span>
          </Button>
          <Button
            size="sm"
            disabled={viewOnly}
            title={viewOnly ? "You can only view this design" : `Restore version ${viewing.version} as the current design`}
            onClick={async () => {
              if (!confirm(`Restore version ${viewing.version} as the current design? Version history is kept.${versionInfo.changedSinceVersion ? "\n\nThe current design has changes that are not in a saved version; they will be replaced." : ""}`)) return;
              await restoreVersion(viewing.version);
              router.push(useEditor.getState().links.self);
            }}
          >
            <span className="xl:hidden">Restore</span>
            <span className="hidden xl:inline">Restore this version</span>
          </Button>
        </>
      ) : (
        <Button
          variant="primary"
          size="sm"
          disabled={viewOnly || !versionInfo.changedSinceVersion}
          onClick={() => setDialog("save-version")}
          aria-label="Save version"
          title={versionInfo.changedSinceVersion ? "Save a new version (Ctrl/⌘+S)" : "No changes since the last saved version"}
          className="disabled:!border-transparent disabled:!bg-slate-200 disabled:!text-slate-400 disabled:!opacity-100"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
            <path d="M17 21v-8H7v8M7 3v5h8" />
          </svg>
          <span className="sr-only">Save version</span>
        </Button>
      )}
      {access === "owner" ? (
        <Button size="sm" onClick={() => setDialog("share")} aria-label="Share" title="Share: who can open this design, and its link" className="ml-1">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
          </svg>
          <span className="sr-only">Share</span>
        </Button>
      ) : (
        <span
          className="ml-1 hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 lg:inline"
          title={owner ? `Owned by ${owner.name}` : undefined}
        >
          {viewOnly ? "View only" : "Can edit"}{owner ? ` · ${owner.name}` : ""}
        </span>
      )}
      <UserMenu user={user} />
      <button
        type="button"
        onClick={() => st.setPanelOpen(!panelOpen)}
        aria-pressed={panelOpen}
        aria-label="Toggle Properties panel"
        title={`${panelOpen ? "Hide" : "Show"} ${simStatus === "off" ? "Properties" : "Values"} panel (Ctrl/⌘+B)`}
        className="flex shrink-0 flex-col items-center rounded px-1 pb-0.5 pt-1 leading-none text-slate-500 hover:bg-slate-100 aria-pressed:text-slate-700"
      >
        <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <rect x="2" y="3" width="14" height="12" rx="1.5" />
          <path d="M11.5 3v12" />
          {panelOpen && <rect x="11.5" y="3" width="4.5" height="12" fill="currentColor" stroke="none" opacity="0.35" />}
        </svg>
        <span className="mt-0.5 hidden text-[9px] font-medium xl:block">{simStatus === "off" ? "Properties" : "Values"}</span>
      </button>
      </div>
      {/* Narrow screens: the search opens as a full-width field over the bar. */}
      {searchOpen && (
        <div className="absolute inset-0 z-30 flex items-center gap-2 bg-white px-2 lg:hidden">
          <button type="button" onClick={() => setSearchOpen(false)} className="shrink-0 rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100" title="Close search (the filter stays on)" aria-label="Close search">←</button>
          {searchField}
        </div>
      )}

      {dialog === "info" && <DesignInfoModal onClose={close} />}
      {dialog === "save-version" && <SaveVersionModal onClose={close} />}
      {dialog === "dictionary" && <DataDictionaryModal onClose={close} />}
      {dialog === "history" && <VersionHistoryModal onClose={close} />}
      {dialog === "settings" && <SettingsModal onClose={close} />}
      {dialog === "share" && <ShareModal nodeType="design" id={st.id} name={meta.name} href={links.self} onClose={close} />}
      {dialog === "sql" && <ExportSqlModal onClose={close} />}
      {dialog === "import" && (
        <ImportModal
          replacing
          onClose={close}
          onImport={({ meta: m, data, source }) => {
            // SQL carries neither scenarios nor regions: keep this design's own.
            if (source === "sql") {
              const cur = useEditor.getState().data;
              data.scenarios = cur.scenarios;
              data.regions = cur.regions;
            }
            useEditor.getState().replaceAll(data, m);
            close();
          }}
        />
      )}
    </header>
  );
}
