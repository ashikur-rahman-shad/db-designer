"use client";
import { createContext, useContext, useRef, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { startDrag, type TreeItem } from "./homeDnd";

/** "design:<id>" or "folder:<id>". */
export type ItemKey = string;
/** Where an item was clicked; Shift+click selects a range in that place's visible order. */
export type SelectScope = "main" | "side";

export const keyOf = (i: TreeItem): ItemKey => `${i.kind}:${i.id}`;
export function itemOf(key: ItemKey): TreeItem {
  const at = key.indexOf(":");
  return { kind: key.slice(0, at) as TreeItem["kind"], id: key.slice(at + 1) };
}

interface SelectionValue {
  selected: ReadonlySet<ItemKey>;
  /** Checkbox mode: a plain click toggles instead of opening. */
  selectMode: boolean;
  /** Visible item order per place, for Shift+click ranges. */
  orders: Record<SelectScope, ItemKey[]>;
  setSelected: (next: Set<ItemKey>) => void;
}

const SelectionContext = createContext<SelectionValue & { anchor: { current: ItemKey | null } }>({
  selected: new Set(), selectMode: false, orders: { main: [], side: [] }, setSelected: () => {}, anchor: { current: null },
});

export function SelectionProvider({ children, ...value }: SelectionValue & { children: ReactNode }) {
  const anchor = useRef<ItemKey | null>(null);
  return <SelectionContext.Provider value={{ ...value, anchor }}>{children}</SelectionContext.Provider>;
}

export function useSelection() {
  return useContext(SelectionContext);
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Elements inside an item that keep their own click behaviour (⋯ menus, chevrons). */
const NO_SELECT = "[data-no-select]";
/** The item's checkbox: always toggles. */
const TOGGLE = "[data-select-toggle]";

/**
 * Everything that makes an item selectable and draggable:
 * - Ctrl+click (Windows/Linux) or ⌘+click (Mac) toggles it, Shift+click selects a range, in checkbox mode a plain
 *   click toggles. These clicks never open the item. On a Mac, Ctrl+click adds an unselected item and opens the menu on
 *   a selected one (it is the system right-click there).
 * - A plain click clears the selection and does the item's normal thing (open the folder / design).
 * - Dragging a selected item drags the whole selection.
 */
export function useSelectable(item: TreeItem, scope: SelectScope) {
  const { selected, selectMode, orders, setSelected, anchor } = useContext(SelectionContext);
  const key = keyOf(item);
  const isSelected = selected.has(key);

  const toggle = () => {
    const next = new Set(selected);
    if (!next.delete(key)) next.add(key);
    anchor.current = key;
    setSelected(next);
  };
  const range = (additive: boolean) => {
    const order = orders[scope];
    const from = anchor.current ? order.indexOf(anchor.current) : -1;
    const to = order.indexOf(key);
    if (from < 0 || to < 0) return toggle();
    const next = additive ? new Set(selected) : new Set<ItemKey>();
    for (const k of order.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(k);
    setSelected(next);
  };
  const handled = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };

  return {
    selected: isSelected,
    /** Spread onto the item's outer element. */
    props: {
      "data-selected": isSelected || undefined,
      onClickCapture: (e: MouseEvent) => {
        const t = e.target as HTMLElement;
        const additive = e.metaKey || e.ctrlKey;
        if (t.closest(TOGGLE)) { handled(e); return toggle(); }
        if (e.shiftKey) { handled(e); return range(additive); }
        if (additive) { handled(e); return toggle(); }
        if (t.closest(NO_SELECT)) return;
        if (selectMode) { handled(e); return toggle(); }
        anchor.current = key;
        if (selected.size) setSelected(new Set());
      },
      // On a Mac, Ctrl+click is the system right-click. On an unselected item it adds the item to the selection (like
      // ⌘+click); on a selected item it stays a right-click, so the menu for the whole selection opens.
      onContextMenuCapture: (e: MouseEvent) => {
        if (isMac() && e.ctrlKey && e.button === 0 && !isSelected) { handled(e); toggle(); }
      },
      draggable: true,
      onDragStart: (e: DragEvent) => startDrag(e, isSelected && selected.size > 1 ? [...selected].map(itemOf) : [item]),
    },
  };
}

/** The item's checkbox, shown while selecting. */
export function SelectCheck({ selected, className = "" }: { selected: boolean; className?: string }) {
  const { selectMode, selected: all } = useSelection();
  if (!selectMode && all.size === 0) return null;
  return (
    <span
      data-select-toggle
      role="checkbox"
      aria-checked={selected}
      aria-label={selected ? "Deselect" : "Select"}
      className={`flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border text-[10px] leading-none ${
        selected ? "border-blue-600 bg-blue-600 text-white" : "border-slate-400 bg-white hover:border-blue-500"
      } ${className}`}
    >
      {selected && "✓"}
    </span>
  );
}
