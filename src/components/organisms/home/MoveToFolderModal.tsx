"use client";
import { useState, type ReactNode } from "react";
import { buildFolderTree, isWithin, type FolderNode } from "@/domain/folderTree";
import type { Folder } from "@/domain/types";
import { Button } from "../../atoms/Button";
import { Modal } from "../../molecules/Modal";

/**
 * Pick a destination folder (or the top level). Folders being moved, and everything inside them, cannot be picked.
 */
export function MoveToFolderModal({
  title, folders, current, movingFolderIds = [], onClose, onMove,
}: {
  title: string;
  folders: Folder[];
  /** Where the items are now (null = top level; undefined = they are in different places). */
  current?: string | null;
  movingFolderIds?: string[];
  onClose: () => void;
  onMove: (folderId: string | null) => void;
}) {
  const [target, setTarget] = useState<string | null | undefined>(current);
  const tree = buildFolderTree(folders, []);
  const blocked = (id: string) => movingFolderIds.some((m) => isWithin(folders, id, m));

  const option = (id: string | null, label: string, depth: number, disabled = false) => (
    <button
      key={id ?? "root"}
      type="button"
      disabled={disabled}
      onClick={() => setTarget(id)}
      style={{ paddingLeft: depth * 18 + 8 }}
      className={`flex w-full items-center gap-2 rounded py-1.5 pr-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
        target === id ? "bg-blue-100 font-medium text-blue-800" : "hover:bg-slate-100"
      }`}
    >
      <span aria-hidden>{id ? "📁" : "🏠"}</span>
      <span className="truncate">{label}</span>
      {id === current && <span className="ml-auto text-xs text-slate-400">current</span>}
    </button>
  );
  const branch = (n: FolderNode, depth: number): ReactNode[] => [
    option(n.folder.id, n.folder.name, depth, blocked(n.folder.id)),
    ...n.folders.flatMap((c) => branch(c, depth + 1)),
  ];

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={target === undefined || target === current} onClick={() => target !== undefined && onMove(target)}>Move here</Button></>}
    >
      <div className="space-y-0.5">
        {option(null, "Top level (no folder)", 0)}
        {tree.folders.flatMap((n) => branch(n, 1))}
      </div>
    </Modal>
  );
}
