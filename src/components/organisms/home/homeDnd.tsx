"use client";
import { createContext, useContext, useState, type DragEvent, type ReactNode } from "react";

/** An item of the home page tree: a design or a folder. */
export type TreeItem = { kind: "design"; id: string } | { kind: "folder"; id: string };
/** Called with everything that was dragged (one item, or the whole selection). */
export type DropHandler = (items: TreeItem[], folderId: string | null) => void;

const DRAG_TYPE = "application/x-dbd-tree-item";
const ROOT = "__root__";

/** The one drop target under the pointer (innermost wins), shared by sidebar, breadcrumbs and the main view. */
const DropContext = createContext<{ over: string | null; setOver: (key: string | null) => void; onDrop: DropHandler }>({
  over: null, setOver: () => {}, onDrop: () => {},
});

export function DropProvider({ onDrop, children }: { onDrop: DropHandler; children: ReactNode }) {
  const [over, setOver] = useState<string | null>(null);
  return (
    <DropContext.Provider value={{ over, setOver, onDrop }}>
      <div className="contents" onDragEnd={() => setOver(null)} onDrop={() => setOver(null)}>{children}</div>
    </DropContext.Provider>
  );
}

const isItem = (v: unknown): v is TreeItem =>
  !!v && typeof v === "object" && ((v as TreeItem).kind === "design" || (v as TreeItem).kind === "folder") && typeof (v as TreeItem).id === "string";

function readDrag(e: DragEvent): TreeItem[] {
  try {
    const v = JSON.parse(e.dataTransfer.getData(DRAG_TYPE));
    return (Array.isArray(v) ? v : [v]).filter(isItem);
  } catch {
    return [];
  }
}

/**
 * Props that make an element accept drops into `folderId` (null = top level). `scope` separates several targets for the
 * same folder (e.g. sidebar row vs. breadcrumb) so only the hovered one lights up. `over` is true while it is the target.
 */
export function useDropTarget(folderId: string | null, scope = "") {
  const ctx = useContext(DropContext);
  const key = `${scope}:${folderId ?? ROOT}`;
  const props = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (ctx.over !== key) ctx.setOver(key);
    },
    onDragLeave: (e: DragEvent) => {
      if (ctx.over === key && !e.currentTarget.contains(e.relatedTarget as Node | null)) ctx.setOver(null);
    },
    onDrop: (e: DragEvent) => {
      ctx.setOver(null);
      const items = readDrag(e);
      if (!items.length) return;
      e.preventDefault();
      e.stopPropagation();
      ctx.onDrop(items, folderId);
    },
  };
  return { over: ctx.over === key, props };
}

/**
 * Starts dragging `items` (one item, or the whole selection). Also used when the drag begins on a link inside the item
 * (the design name): the browser's link drag bubbles here and carries our payload too. The drag image is the item itself,
 * or a "N items" badge for a selection.
 */
export function startDrag(e: DragEvent, items: TreeItem[]) {
  e.stopPropagation();
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(items));
  e.dataTransfer.effectAllowed = "move";
  const el = e.currentTarget as HTMLElement;
  if (items.length > 1) {
    const badge = document.createElement("div");
    badge.textContent = `${items.length} items`;
    badge.style.cssText = "position:fixed;top:-100px;left:0;padding:4px 10px;border-radius:9999px;background:#2563eb;color:#fff;font:600 12px system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.25)";
    document.body.appendChild(badge);
    e.dataTransfer.setDragImage(badge, -12, -8);
    setTimeout(() => badge.remove(), 0);
  } else {
    const r = el.getBoundingClientRect();
    e.dataTransfer.setDragImage(el, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top));
  }
}
