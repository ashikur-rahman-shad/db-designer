import type { FolderNode, TreeEntry } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";
import type { MenuEntry } from "../../molecules/MenuDropdown";

/** Everything the home page views can ask the page to do. */
export interface HomeActions {
  /** Show a folder in the main area (null = top level). */
  openFolder: (folderId: string | null) => void;
  /** Open a design in the editor. */
  openDesign: (designId: string) => void;
  /** The design's address (/files/<owner>/<folders…>/<design>). */
  designHref: (d: DesignSummary) => string;
  /** The item's own sharing state, for a badge (null = none of its own / not the owner). */
  sharing: (type: "folder" | "design", id: string) => "private" | "shared" | "public" | null;
  /** Expand / collapse a folder in the trees. */
  toggle: (folderId: string) => void;
  newDesign: (folderId: string | null) => void;
  newFolder: (parentId: string | null) => void;
  folderMenu: (node: FolderNode) => MenuEntry[];
  designMenu: (d: DesignSummary) => MenuEntry[];
  /** A folder's contents in display order (folders first, or mixed — the "Folders first" option and the sort). */
  arrange: (folders: FolderNode[], designs: DesignSummary[]) => TreeEntry[];
  /** Open a context menu at a screen point. */
  showMenu: (at: { x: number; y: number }, entries: MenuEntry[]) => void;
}

/** onContextMenu handler that opens `entries` at the pointer. */
export const contextMenu = (actions: HomeActions, entries: () => MenuEntry[]) => (e: React.MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
  actions.showMenu({ x: e.clientX, y: e.clientY }, entries());
};

/** onClick handler for a "⋯" button: opens `entries` below the button, right-aligned. */
export const buttonMenu = (actions: HomeActions, entries: () => MenuEntry[]) => (e: React.MouseEvent<HTMLElement>) => {
  e.preventDefault();
  e.stopPropagation();
  const r = e.currentTarget.getBoundingClientRect();
  actions.showMenu({ x: r.right - 192, y: r.bottom + 4 }, entries());
};

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
