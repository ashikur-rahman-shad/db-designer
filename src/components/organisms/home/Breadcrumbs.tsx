"use client";
import type { Folder } from "@/domain/types";
import { useDropTarget } from "./homeDnd";
import { HomeIcon } from "./icons";

/** "All designs › Banking › Core": click to go up, drop onto a segment to move an item there. */
export function Breadcrumbs({ path, onOpen, rootLabel = "All designs" }: { path: Folder[]; onOpen: (folderId: string | null) => void; rootLabel?: string }) {
  return (
    <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-0.5 text-sm">
      <Crumb folderId={null} label={rootLabel} last={path.length === 0} onOpen={onOpen} />
      {path.map((f, i) => (
        <span key={f.id} className="flex min-w-0 items-center gap-0.5">
          <span className="px-0.5 text-slate-300" aria-hidden>›</span>
          <Crumb folderId={f.id} label={f.name} last={i === path.length - 1} onOpen={onOpen} />
        </span>
      ))}
    </nav>
  );
}

function Crumb({ folderId, label, last, onOpen }: { folderId: string | null; label: string; last: boolean; onOpen: (id: string | null) => void }) {
  const drop = useDropTarget(folderId, "crumb");
  return (
    <button
      type="button"
      {...drop.props}
      onClick={() => onOpen(folderId)}
      aria-current={last ? "page" : undefined}
      className={`flex max-w-56 items-center gap-1 truncate rounded px-1.5 py-0.5 ${
        drop.over ? "bg-blue-100 ring-2 ring-blue-300" : last ? "font-semibold text-slate-900" : "text-slate-500 hover:bg-slate-200 hover:text-slate-800"
      }`}
    >
      {folderId === null && <HomeIcon className="h-3.5 w-3.5" />}
      <span className="truncate">{label}</span>
    </button>
  );
}
