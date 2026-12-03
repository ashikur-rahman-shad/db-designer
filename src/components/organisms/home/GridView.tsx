"use client";
import Link from "next/link";
import { countDesigns, type FolderNode, type TreeEntry } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";
import { buttonMenu, contextMenu, plural, type HomeActions } from "./homeActions";
import { useDropTarget } from "./homeDnd";
import { SelectCheck, useSelectable } from "./homeSelection";
import { DiagramIcon, FolderIcon, UiIcon } from "./icons";
import type { ViewItems } from "./views";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4";

/**
 * Same-sized cards (folders open on click and take drops). With "Folders first" the designs start on a new row after
 * the folders (two grids with identical columns, so cards keep the same size); otherwise one mixed grid.
 */
export function GridView({ items, actions, foldersFirst }: { items: ViewItems; actions: HomeActions; foldersFirst: boolean }) {
  const card = (e: TreeEntry) => e.kind === "folder"
    ? <FolderCard key={`f:${e.node.folder.id}`} node={e.node} location={items.locations?.get(e.node.folder.id)} actions={actions} />
    : <DesignCard key={`d:${e.design.id}`} design={e.design} location={items.locations?.get(e.design.id)} actions={actions} />;
  const entries = items.entries ?? actions.arrange(items.folders, items.designs);
  if (!foldersFirst) return <div className={GRID}>{entries.map(card)}</div>;
  const fs = entries.filter((e) => e.kind === "folder"), ds = entries.filter((e) => e.kind === "design");
  return (
    <div className="space-y-4">
      {fs.length > 0 && <div className={GRID}>{fs.map(card)}</div>}
      {ds.length > 0 && <div className={GRID}>{ds.map(card)}</div>}
    </div>
  );
}

/** Same shape as a design card: name, its description (or a preview of what is inside), counts and Open. */
function FolderCard({ node, location, actions }: { node: FolderNode; location?: string; actions: HomeActions }) {
  const drop = useDropTarget(node.folder.id, "main");
  const sel = useSelectable({ kind: "folder", id: node.folder.id }, "main", () => actions.openFolder(node.folder.id));
  const n = countDesigns(node);
  const inside = actions.arrange(node.folders, node.designs).map((e) => (e.kind === "folder" ? e.node.folder.name : e.design.name));
  const counts = [node.folders.length ? plural(node.folders.length, "folder") : "", plural(n, "design")].filter(Boolean).join(" · ");
  return (
    <div
      {...drop.props}
      {...sel.props}
      onContextMenu={contextMenu(actions, () => actions.folderMenu(node))}
      className={`group flex cursor-pointer flex-col rounded-lg border p-4 shadow-sm transition-colors ${
        drop.over ? "border-blue-400 bg-blue-50 ring-2 ring-blue-200"
          : sel.selected ? "border-blue-500 bg-blue-50 ring-2 ring-blue-300"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
      title={`${node.folder.description ? `${node.folder.description}\n\n` : ""}Double-click to open “${node.folder.name}”`}
    >
      <div className="flex items-start gap-2">
        <SelectCheck selected={sel.selected} className="mt-1" />
        <FolderIcon className="mt-0.5 h-5 w-5" />
        <span className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900" title={node.folder.name}>{node.folder.name}</span>
        <MoreButton onClick={buttonMenu(actions, () => actions.folderMenu(node))} />
      </div>
      {location && <p className="mt-0.5 truncate text-xs text-slate-400">in {location}</p>}
      <p className="mt-1 line-clamp-2 min-h-10 text-sm text-slate-600">
        {node.folder.description || (inside.length ? inside.join(", ") : <span className="italic text-slate-400">Empty folder</span>)}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <span className="text-xs text-slate-400">{counts}</span>
        <button
          type="button"
          data-no-select
          onClick={(e) => { e.stopPropagation(); actions.openFolder(node.folder.id); }}
          className="ml-auto rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700"
        >
          Open
        </button>
      </div>
    </div>
  );
}

function DesignCard({ design: d, location, actions }: { design: DesignSummary; location?: string; actions: HomeActions }) {
  const sel = useSelectable({ kind: "design", id: d.id }, "main", () => actions.openDesign(d.id));
  return (
    <div
      {...sel.props}
      onContextMenu={contextMenu(actions, () => actions.designMenu(d))}
      className={`group flex flex-col rounded-lg border p-4 shadow-sm transition-colors ${
        sel.selected ? "border-blue-500 bg-blue-50 ring-2 ring-blue-300" : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <div className="flex items-start gap-2">
        <SelectCheck selected={sel.selected} className="mt-1" />
        <DiagramIcon className="mt-0.5 h-5 w-5" />
        <Link href={`/designs/${d.id}`} className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900 hover:text-blue-700" title={d.name}>
          {d.name}
        </Link>
        <MoreButton onClick={buttonMenu(actions, () => actions.designMenu(d))} />
      </div>
      {location && <p className="mt-0.5 truncate text-xs text-slate-400">in {location}</p>}
      <p className="mt-1 line-clamp-2 min-h-10 text-sm text-slate-600">
        {d.shortDescription || <span className="italic text-slate-400">No description</span>}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <span className="text-xs text-slate-400" title={`Updated ${new Date(d.updatedAt).toLocaleString()}`}>
          {plural(d.tableCount, "table")} · {new Date(d.updatedAt).toLocaleDateString()}
        </span>
        <Link href={`/designs/${d.id}`} data-no-select className="ml-auto rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700">
          Open
        </Link>
      </div>
    </div>
  );
}

export function MoreButton({ onClick }: { onClick: (e: React.MouseEvent<HTMLElement>) => void }) {
  return (
    <button
      type="button"
      data-no-select
      aria-label="More actions"
      title="More actions"
      onClick={onClick}
      className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
    >
      <UiIcon name="more" />
    </button>
  );
}
