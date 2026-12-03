"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { countDesigns, type FolderNode } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";
import { MoreButton } from "./GridView";
import { buttonMenu, contextMenu, plural, type HomeActions } from "./homeActions";
import { useDropTarget } from "./homeDnd";
import { SelectCheck, useSelectable } from "./homeSelection";
import { DiagramIcon, FolderIcon } from "./icons";

const INDENT = 20;

/** The current folder as an expandable tree, with design details on each row. */
export function TreeView({
  folders, designs, collapsed, forceExpanded, actions,
}: {
  folders: FolderNode[];
  designs: DesignSummary[];
  collapsed: ReadonlySet<string>;
  /** Every folder open (while searching). */
  forceExpanded?: boolean;
  actions: HomeActions;
}) {
  return (
    <div role="tree" aria-label="Designs">
      <Level folders={folders} designs={designs} depth={0} collapsed={collapsed} forceExpanded={forceExpanded} actions={actions} />
    </div>
  );
}

type LevelProps = { folders: FolderNode[]; designs: DesignSummary[]; depth: number; collapsed: ReadonlySet<string>; forceExpanded?: boolean; actions: HomeActions };

function Level({ folders, designs, ...rest }: LevelProps) {
  return (
    <>
      {rest.actions.arrange(folders, designs).map((e) => e.kind === "folder"
        ? <FolderBranch key={`f:${e.node.folder.id}`} node={e.node} {...rest} />
        : <DesignRow key={`d:${e.design.id}`} design={e.design} depth={rest.depth} actions={rest.actions} />)}
    </>
  );
}

function FolderBranch({ node, depth, collapsed, forceExpanded, actions }: Omit<LevelProps, "folders" | "designs"> & { node: FolderNode }) {
  const { folder } = node;
  const open = forceExpanded || !collapsed.has(folder.id);
  const drop = useDropTarget(folder.id, "main");
  const sel = useSelectable({ kind: "folder", id: folder.id }, "main", () => actions.openFolder(folder.id));
  const empty = node.folders.length === 0 && node.designs.length === 0;
  const total = countDesigns(node);
  return (
    <div role="treeitem" aria-expanded={open} aria-selected={sel.selected} {...drop.props} className={drop.over ? "bg-blue-50" : ""}>
      <Row depth={depth} sel={sel} highlight={drop.over} onContextMenu={contextMenu(actions, () => actions.folderMenu(node))}>
        <SelectCheck selected={sel.selected} />
        <button
          type="button"
          data-no-select
          onClick={() => actions.toggle(folder.id)}
          aria-label={open ? "Collapse" : "Expand"}
          title={open ? "Collapse" : "Expand"}
          className="-ml-1 flex h-6 w-5 shrink-0 items-center justify-center rounded text-xs text-slate-400 hover:bg-slate-200"
        >
          <span className={`transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
        </button>
        <div className="flex min-w-0 flex-1 cursor-default items-center gap-1.5 py-2 text-left" title={`Double-click to open “${folder.name}”`}>
          <FolderIcon open={open && !empty} />
          <span className="truncate text-sm font-semibold text-slate-800">{folder.name}</span>
          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-500" title={`${plural(total, "design")} inside`}>{total}</span>
          {folder.description && <span className="hidden min-w-0 flex-1 truncate text-xs font-normal text-slate-500 sm:inline" title={folder.description}>— {folder.description}</span>}
        </div>
        <button type="button" data-no-select onClick={() => actions.openFolder(folder.id)} className="hidden shrink-0 rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-200 group-hover:inline">
          Open folder
        </button>
        <MoreButton onClick={buttonMenu(actions, () => actions.folderMenu(node))} />
      </Row>
      {open && (
        <div role="group">
          {empty ? (
            <p className="border-b border-slate-100 py-1.5 text-xs italic text-slate-400" style={{ paddingLeft: (depth + 1) * INDENT + 30 }}>
              Empty folder — drag designs here
            </p>
          ) : (
            <Level folders={node.folders} designs={node.designs} depth={depth + 1} collapsed={collapsed} forceExpanded={forceExpanded} actions={actions} />
          )}
        </div>
      )}
    </div>
  );
}

function DesignRow({ design: d, depth, actions }: { design: DesignSummary; depth: number; actions: HomeActions }) {
  const sel = useSelectable({ kind: "design", id: d.id }, "main", () => actions.openDesign(d.id));
  return (
    <div role="treeitem" aria-selected={sel.selected}>
      <Row depth={depth} sel={sel} onContextMenu={contextMenu(actions, () => actions.designMenu(d))}>
        <SelectCheck selected={sel.selected} />
        <span className="w-3 shrink-0" />
        <Link href={`/designs/${d.id}`} className="flex min-w-0 flex-1 items-center gap-2 py-2">
          <DiagramIcon />
          <span className="max-w-[60%] shrink-0 truncate text-sm font-medium text-slate-900 hover:text-blue-700" title={d.name}>{d.name}</span>
          <span className="hidden min-w-0 flex-1 truncate text-xs text-slate-500 sm:inline">{d.shortDescription && `— ${d.shortDescription}`}</span>
        </Link>
        <span className="hidden shrink-0 text-xs text-slate-400 md:inline" title={`Updated ${new Date(d.updatedAt).toLocaleString()}`}>
          {plural(d.tableCount, "table")} · {new Date(d.updatedAt).toLocaleDateString()}
        </span>
        <Link href={`/designs/${d.id}`} data-no-select className="shrink-0 rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700">Open</Link>
        <MoreButton onClick={buttonMenu(actions, () => actions.designMenu(d))} />
      </Row>
    </div>
  );
}

function Row({
  depth, sel, highlight, onContextMenu, children,
}: { depth: number; sel: ReturnType<typeof useSelectable>; highlight?: boolean; onContextMenu: (e: React.MouseEvent) => void; children: ReactNode }) {
  return (
    <div
      {...sel.props}
      onContextMenu={onContextMenu}
      className={`group flex items-center gap-2 border-b border-slate-100 pr-2 ${highlight ? "bg-blue-100" : sel.selected ? "bg-blue-50 shadow-[inset_3px_0_0_#3b82f6]" : "hover:bg-slate-50"}`}
      style={{ paddingLeft: depth * INDENT + 8 }}
    >
      {children}
    </div>
  );
}
