"use client";
import Link from "next/link";
import { countDesigns, type DesignSort, type FolderNode } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";
import { MoreButton } from "./GridView";
import { buttonMenu, contextMenu, plural, type HomeActions } from "./homeActions";
import { useDropTarget } from "./homeDnd";
import { SelectCheck, useSelectable } from "./homeSelection";
import { DiagramIcon, FolderIcon } from "./icons";
import type { ViewItems } from "./views";

/** A details table (like a file manager): folders first, then designs. Column headers change the sort. */
export function ListView({
  items, sort, onSort, actions,
}: { items: ViewItems; sort: DesignSort; onSort: (s: DesignSort) => void; actions: HomeActions }) {
  const showLocation = !!items.locations;
  const head = (label: string, s: DesignSort | null, cls = "") => (
    <th className={`px-3 py-2 text-left font-medium ${cls}`}>
      {s ? (
        <button type="button" onClick={() => onSort(s)} className={`hover:text-slate-900 ${sort === s ? "text-slate-900" : ""}`}>
          {label} {sort === s && <span aria-hidden>{s === "name" ? "↑" : "↓"}</span>}
        </button>
      ) : label}
    </th>
  );
  return (
    <div>
      <table className="w-full table-fixed text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
          <tr>
            {head("Name", "name", "w-[34%]")}
            {head(showLocation ? "Location" : "Description", null, "hidden md:table-cell")}
            {head("Tables", "tables", "w-20 hidden sm:table-cell")}
            {head("Updated", "updated", "w-44 hidden lg:table-cell")}
            <th className="w-24" />
          </tr>
        </thead>
        <tbody>
          {(items.entries ?? actions.arrange(items.folders, items.designs)).map((e) => e.kind === "folder"
            ? <FolderRow key={`f:${e.node.folder.id}`} node={e.node} location={items.locations?.get(e.node.folder.id)} actions={actions} />
            : <DesignRow key={`d:${e.design.id}`} design={e.design} location={items.locations?.get(e.design.id)} actions={actions} />)}
        </tbody>
      </table>
    </div>
  );
}

function FolderRow({ node, location, actions }: { node: FolderNode; location?: string; actions: HomeActions }) {
  const drop = useDropTarget(node.folder.id, "main");
  const sel = useSelectable({ kind: "folder", id: node.folder.id }, "main", () => actions.openFolder(node.folder.id));
  return (
    <tr
      {...drop.props}
      {...sel.props}
      aria-selected={sel.selected}
      onContextMenu={contextMenu(actions, () => actions.folderMenu(node))}
      className={`cursor-pointer border-b border-slate-100 last:border-0 ${drop.over ? "bg-blue-100" : sel.selected ? "bg-blue-50 shadow-[inset_3px_0_0_#3b82f6]" : "hover:bg-slate-50"}`}
    >
      <td className="px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <SelectCheck selected={sel.selected} />
          <FolderIcon />
          <span className="truncate font-medium text-slate-800">{node.folder.name}</span>
        </div>
      </td>
      <td className="hidden truncate px-3 py-2 text-slate-500 md:table-cell" title={node.folder.description || undefined}>
        {location ?? (node.folder.description || [node.folders.length ? plural(node.folders.length, "folder") : "", plural(countDesigns(node), "design")].filter(Boolean).join(" · "))}
      </td>
      <td className="hidden px-3 py-2 text-slate-400 sm:table-cell">—</td>
      <td className="hidden px-3 py-2 text-slate-400 lg:table-cell">—</td>
      <td className="px-2 py-1 text-right"><MoreButton onClick={buttonMenu(actions, () => actions.folderMenu(node))} /></td>
    </tr>
  );
}

function DesignRow({ design: d, location, actions }: { design: DesignSummary; location?: string; actions: HomeActions }) {
  const sel = useSelectable({ kind: "design", id: d.id }, "main", () => actions.openDesign(d.id));
  return (
    <tr
      {...sel.props}
      aria-selected={sel.selected}
      onContextMenu={contextMenu(actions, () => actions.designMenu(d))}
      className={`border-b border-slate-100 last:border-0 ${sel.selected ? "bg-blue-50 shadow-[inset_3px_0_0_#3b82f6]" : "hover:bg-slate-50"}`}
    >
      <td className="px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
        <SelectCheck selected={sel.selected} />
        <Link href={`/designs/${d.id}`} className="flex min-w-0 items-center gap-2 font-medium text-slate-900 hover:text-blue-700" title={d.name}>
          <DiagramIcon />
          <span className="truncate">{d.name}</span>
        </Link>
        </div>
      </td>
      <td className="hidden truncate px-3 py-2 text-slate-500 md:table-cell" title={location ?? d.shortDescription}>
        {location ?? (d.shortDescription || <span className="italic text-slate-300">—</span>)}
      </td>
      <td className="hidden px-3 py-2 tabular-nums text-slate-600 sm:table-cell">{d.tableCount}</td>
      <td className="hidden whitespace-nowrap px-3 py-2 text-slate-500 lg:table-cell" title={new Date(d.updatedAt).toLocaleString()}>
        {new Date(d.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
      </td>
      <td className="px-2 py-1">
        <div className="flex items-center justify-end gap-1">
          <Link href={`/designs/${d.id}`} data-no-select className="rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700">Open</Link>
          <MoreButton onClick={buttonMenu(actions, () => actions.designMenu(d))} />
        </div>
      </td>
    </tr>
  );
}
