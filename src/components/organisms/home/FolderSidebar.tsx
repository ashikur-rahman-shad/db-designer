"use client";
import Link from "next/link";
import type { FolderNode, FolderTree } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";
import { contextMenu, buttonMenu, type HomeActions } from "./homeActions";
import { useDropTarget } from "./homeDnd";
import { useSelectable } from "./homeSelection";
import { DiagramIcon, FolderIcon, HomeIcon, ShareBadge, UiIcon } from "./icons";

const INDENT = 12;

/**
 * VS Code–style explorer: the whole folder tree with its designs. Clicking a folder shows it in the main area, the
 * chevron folds it; designs open on click. Right-click (or ⋯) for actions; drag to move.
 */
export function FolderSidebar({
  tree, current, collapsed, actions, onCollapseAll, rootLabel, canCreate,
}: {
  tree: FolderTree;
  /** "My files" / "<owner>'s files". */
  rootLabel: string;
  /** May create folders / designs here (the owner's own files). */
  canCreate: boolean;
  current: string | null;
  collapsed: ReadonlySet<string>;
  actions: HomeActions;
  onCollapseAll: () => void;
}) {
  const root = useDropTarget(null, "side");
  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50 text-[13px]">
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-slate-200 pl-3 pr-1">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Explorer</span>
        {canCreate && <ToolButton title="New design in the selected folder" onClick={() => actions.newDesign(current)} icon="newFile" />}
        {canCreate && <ToolButton title="New folder in the selected folder" onClick={() => actions.newFolder(current)} icon="newFolder" />}
        <ToolButton title="Collapse all folders" onClick={onCollapseAll} icon="collapse" />
      </div>
      <div
        {...root.props}
        className={`scroll-thin min-h-0 flex-1 overflow-auto py-1 ${root.over ? "bg-blue-50 outline-2 -outline-offset-2 outline-blue-300" : ""}`}
        role="tree"
        aria-label="Folders"
        onContextMenu={contextMenu(actions, () => canCreate ? [
          { label: "New design…", onClick: () => actions.newDesign(null) },
          { label: "New folder…", onClick: () => actions.newFolder(null) },
        ] : [{ label: `Open ${rootLabel}`, onClick: () => actions.openFolder(null) }])}
      >
        <button
          type="button"
          onClick={() => actions.openFolder(null)}
          className={`flex h-[26px] w-full items-center gap-1.5 pl-2 pr-2 text-left ${current === null ? "bg-slate-200 font-medium text-slate-900" : "hover:bg-slate-200/60"}`}
        >
          <HomeIcon />
          <span className="truncate font-medium">{rootLabel}</span>
        </button>
        <Branch folders={tree.folders} designs={tree.designs} depth={0} current={current} collapsed={collapsed} actions={actions} />
      </div>
    </div>
  );
}

function ToolButton({ title, onClick, icon }: { title: string; onClick: () => void; icon: Parameters<typeof UiIcon>[0]["name"] }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800">
      <UiIcon name={icon} />
    </button>
  );
}

function Branch({
  folders, designs, depth, current, collapsed, actions,
}: { folders: FolderNode[]; designs: DesignSummary[]; depth: number; current: string | null; collapsed: ReadonlySet<string>; actions: HomeActions }) {
  return (
    <>
      {actions.arrange(folders, designs).map((e) => e.kind === "folder"
        ? <FolderItem key={`f:${e.node.folder.id}`} node={e.node} depth={depth} current={current} collapsed={collapsed} actions={actions} />
        : <DesignItem key={`d:${e.design.id}`} design={e.design} depth={depth} actions={actions} />)}
    </>
  );
}

function FolderItem({
  node, depth, current, collapsed, actions,
}: { node: FolderNode; depth: number; current: string | null; collapsed: ReadonlySet<string>; actions: HomeActions }) {
  const { folder } = node;
  const open = !collapsed.has(folder.id);
  const drop = useDropTarget(folder.id, "side");
  const isCurrent = current === folder.id;
  // A click shows the folder in the main area (and unfolds it); Ctrl/⌘+click and Shift+click select instead.
  const sel = useSelectable({ kind: "folder", id: folder.id }, "side", () => { actions.openFolder(folder.id); if (!open) actions.toggle(folder.id); });
  const hasChildren = node.folders.length > 0 || node.designs.length > 0;
  return (
    <div role="treeitem" aria-expanded={open} aria-selected={sel.selected} {...drop.props}>
      <div
        {...sel.props}
        onContextMenu={contextMenu(actions, () => actions.folderMenu(node))}
        className={`group flex h-[26px] cursor-pointer items-center gap-1 pr-1 ${
          drop.over ? "bg-blue-200/70" : sel.selected ? "bg-blue-100 text-blue-950 ring-1 ring-inset ring-blue-400" : isCurrent ? "bg-slate-200 font-medium text-slate-900" : "hover:bg-slate-200/60"
        }`}
        style={{ paddingLeft: depth * INDENT + 4 }}
        title={folder.description ? `${folder.name} — ${folder.description}` : folder.name}
      >
        <button
          type="button"
          data-no-select
          aria-label={open ? "Collapse" : "Expand"}
          onClick={(e) => { e.stopPropagation(); actions.toggle(folder.id); }}
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] text-slate-500 hover:bg-slate-300/60 ${hasChildren ? "" : "invisible"}`}
        >
          <span className={`transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
        </button>
        <FolderIcon open={open && hasChildren} />
        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
        <ShareBadge state={actions.sharing("folder", folder.id)} />
        <button
          type="button"
          data-no-select
          aria-label="Folder actions"
          onClick={buttonMenu(actions, () => actions.folderMenu(node))}
          className="hidden rounded p-0.5 text-slate-500 hover:bg-slate-300/60 group-hover:block"
        >
          <UiIcon name="more" className="h-3.5 w-3.5" />
        </button>
      </div>
      {open && hasChildren && (
        <div role="group" className="relative">
          <span className="pointer-events-none absolute bottom-0 top-0 border-l border-slate-200" style={{ left: depth * INDENT + 11 }} />
          <Branch folders={node.folders} designs={node.designs} depth={depth + 1} current={current} collapsed={collapsed} actions={actions} />
        </div>
      )}
    </div>
  );
}

function DesignItem({ design: d, depth, actions }: { design: DesignSummary; depth: number; actions: HomeActions }) {
  const sel = useSelectable({ kind: "design", id: d.id }, "side", () => actions.openDesign(d.id));
  return (
    <Link
      href={actions.designHref(d)}
      role="treeitem"
      aria-selected={sel.selected}
      {...sel.props}
      onContextMenu={contextMenu(actions, () => actions.designMenu(d))}
      className={`group flex h-[26px] items-center gap-1 pr-1 ${sel.selected ? "bg-blue-100 text-blue-950 ring-1 ring-inset ring-blue-400" : "text-slate-700 hover:bg-slate-200/60"}`}
      style={{ paddingLeft: depth * INDENT + 4 }}
      title={d.shortDescription ? `${d.name} — ${d.shortDescription}` : d.name}
    >
      <span className="w-4 shrink-0" />
      <DiagramIcon className="h-3.5 w-3.5" />
      <span className="min-w-0 flex-1 truncate">{d.name}</span>
      <ShareBadge state={actions.sharing("design", d.id)} />
      <button
        type="button"
        data-no-select
        aria-label="Design actions"
        onClick={buttonMenu(actions, () => actions.designMenu(d))}
        className="hidden rounded p-0.5 text-slate-500 hover:bg-slate-300/60 group-hover:block"
      >
        <UiIcon name="more" className="h-3.5 w-3.5" />
      </button>
    </Link>
  );
}
