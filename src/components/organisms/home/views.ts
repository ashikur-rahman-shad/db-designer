import type { FolderNode, TreeEntry } from "@/domain/folderTree";
import type { DesignSummary } from "@/domain/types";

/** What the grid / list views show: the current folder's children, or (while searching) every match below it. */
export interface ViewItems {
  folders: FolderNode[];
  designs: DesignSummary[];
  /** While searching: where each item lives ("Banking / Core"), keyed by folder or design id. */
  locations?: Map<string, string>;
  /** Display order; when absent the view arranges folders + designs itself. */
  entries?: TreeEntry[];
}
