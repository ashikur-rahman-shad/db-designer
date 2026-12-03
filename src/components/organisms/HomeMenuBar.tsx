"use client";
import type { ViewOptions } from "@/domain/viewOptions";
import type { HomeLayout } from "@/lib/homePrefs";
import { useTheme } from "@/lib/theme";
import { themeMenu } from "@/lib/themeMenu";
import { MenuDropdown } from "../molecules/MenuDropdown";
import { ThemeToggle } from "../molecules/ThemeToggle";
import { UiIcon } from "./home/icons";

/** Top menu of the home page: only the parts that apply without an open design. */
export function HomeMenuBar({
  viewOptions, onChange, onNew, onNewFolder, onImport, onSettings, layout, onLayout, sidebar, onSidebar,
}: {
  viewOptions: ViewOptions;
  onChange: (patch: Partial<ViewOptions>) => void;
  onNew: () => void;
  onNewFolder: () => void;
  onImport: () => void;
  onSettings: () => void;
  /** Home page layout (how designs are listed) and the explorer panel; remembered in this browser. */
  layout: HomeLayout;
  onLayout: (l: HomeLayout) => void;
  sidebar: boolean;
  onSidebar: (show: boolean) => void;
}) {
  const [theme, setTheme] = useTheme();
  return (
    <header className="flex h-11 items-center gap-2 border-b border-slate-200 bg-white px-3">
      <button
        type="button"
        onClick={() => onSidebar(!sidebar)}
        aria-pressed={sidebar}
        aria-label={sidebar ? "Hide the explorer panel" : "Show the explorer panel"}
        title={sidebar ? "Hide the explorer panel" : "Show the explorer panel"}
        className={`hidden rounded p-1 md:block ${sidebar ? "bg-slate-100 text-slate-800" : "text-slate-500"} hover:bg-slate-200 hover:text-slate-800`}
      >
        <UiIcon name="sidebar" />
      </button>
      <span className="mr-2 text-sm font-bold">DB Designer</span>
      <MenuDropdown
        label="File"
        entries={[
          { label: "New design…", onClick: onNew },
          { label: "New folder…", onClick: onNewFolder },
          { label: "Import SQL / JSON…", onClick: onImport },
        ]}
      />
      <MenuDropdown
        label="View"
        entries={[
          { label: "Grid view", checked: layout === "grid", onClick: () => onLayout("grid") },
          { label: "List view", checked: layout === "list", onClick: () => onLayout("list") },
          { label: "Tree view", checked: layout === "tree", onClick: () => onLayout("tree") },
          { label: "Show explorer panel", checked: sidebar, onClick: () => onSidebar(!sidebar) },
          themeMenu(theme, setTheme),
          { type: "separator" },
          { label: "Full view (all columns)", checked: viewOptions.viewMode === "full", onClick: () => onChange({ viewMode: "full" }) },
          { label: "Logical view (logical columns only)", checked: viewOptions.viewMode === "logical", onClick: () => onChange({ viewMode: "logical" }) },
          { type: "separator" },
          { label: "Hide groups (show columns without groups)", checked: viewOptions.hideGroups, onClick: () => onChange({ hideGroups: !viewOptions.hideGroups }) },
          { label: "Show grid", checked: viewOptions.showGrid, onClick: () => onChange({ showGrid: !viewOptions.showGrid }) },
          { label: "Dim the rest when you select something on the diagram", checked: viewOptions.dimOnSelect, onClick: () => onChange({ dimOnSelect: !viewOptions.dimOnSelect }) },
          { label: "Show column attributes", checked: viewOptions.showAttributes, onClick: () => onChange({ showAttributes: !viewOptions.showAttributes }) },
          { label: "Show descriptions", checked: viewOptions.showDescriptions, onClick: () => onChange({ showDescriptions: !viewOptions.showDescriptions }) },
          { label: "Show line annotations", checked: viewOptions.showLabels, onClick: () => onChange({ showLabels: !viewOptions.showLabels }) },
          { label: "Show cardinality markers", checked: viewOptions.showMarkers, onClick: () => onChange({ showMarkers: !viewOptions.showMarkers }) },
        ]}
      />
      <MenuDropdown label="Settings" entries={[{ label: "Diagram settings…", onClick: onSettings }, themeMenu(theme, setTheme)]} />
      <ThemeToggle className="hidden md:flex" />
    </header>
  );
}
