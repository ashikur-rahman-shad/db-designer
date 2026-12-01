"use client";
import Link from "next/link";
import { countDesigns, type FolderNode } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";
import { buttonMenu, contextMenu, plural, type HomeActions } from "./homeActions";
import { useDropTarget } from "./homeDnd";
import { SelectCheck, useSelectable } from "./homeSelection";
import { DiagramIcon, FolderIcon, UiIcon } from "./icons";
import type { ViewItems } from "./views";

/** Cards: folders first (click to open, drop to move into), then designs. */
export function GridView({ items, actions }: { items: ViewItems; actions: HomeActions }) {
  return (
    <div className="space-y-6">
      {items.folders.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Folders</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
            {items.folders.map((n) => <FolderCard key={n.folder.id} node={n} location={items.locations?.get(n.folder.id)} actions={actions} />)}
          </div>
        </section>
      )}
      {items.designs.length > 0 && (
        <section>
          {items.folders.length > 0 && <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Designs</h2>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {items.designs.map((d) => <DesignCard key={d.id} design={d} location={items.locations?.get(d.id)} actions={actions} />)}
          </div>
        </section>
      )}
    </div>
  );
}

function FolderCard({ node, location, actions }: { node: FolderNode; location?: string; actions: HomeActions }) {
  const drop = useDropTarget(node.folder.id, "main");
  const sel = useSelectable({ kind: "folder", id: node.folder.id }, "main");
  const n = countDesigns(node);
  return (
    <div
      {...drop.props}
      {...sel.props}
      onClick={() => actions.openFolder(node.folder.id)}
      onContextMenu={contextMenu(actions, () => actions.folderMenu(node))}
      className={`group flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 shadow-sm transition-colors ${
        drop.over ? "border-blue-400 bg-blue-50 ring-2 ring-blue-200"
          : sel.selected ? "border-blue-500 bg-blue-50 ring-2 ring-blue-300"
          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
      }`}
      title={`Open folder “${node.folder.name}” · Ctrl/⌘+click to select`}
    >
      <SelectCheck selected={sel.selected} />
      <FolderIcon className="h-7 w-7" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-slate-800">{node.folder.name}</div>
        <div className="truncate text-xs text-slate-500">
          {location ? `in ${location}` : [node.folders.length ? plural(node.folders.length, "folder") : "", plural(n, "design")].filter(Boolean).join(" · ")}
        </div>
      </div>
      <MoreButton onClick={buttonMenu(actions, () => actions.folderMenu(node))} />
    </div>
  );
}

function DesignCard({ design: d, location, actions }: { design: DesignSummary; location?: string; actions: HomeActions }) {
  const sel = useSelectable({ kind: "design", id: d.id }, "main");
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
        <Link href={`/designs/${d.id}`} className="ml-auto rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700">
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
