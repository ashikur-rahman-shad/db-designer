"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export type MenuEntry =
  | { type?: "item"; label: string; onClick: () => void; checked?: boolean; disabled?: boolean }
  /** An item that opens a flyout of sub-items on hover (or keyboard focus). */
  | { type: "submenu"; label: string; items: MenuEntry[]; disabled?: boolean }
  | { type: "separator" };

const NARROW = "(max-width: 639px)";
/** True on phone-sized screens, where flyout submenus would run off the screen and hover does not exist. */
function useNarrow() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(NARROW); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

export function MenuDropdown({
  label, entries, ariaLabel, title, align = "left", buttonClassName = "px-2 py-1 text-sm", header,
}: {
  label: ReactNode; entries: MenuEntry[]; ariaLabel?: string; title?: string;
  /** Which edge of the button the menu lines up with. */ align?: "left" | "right"; buttonClassName?: string;
  /** Content shown above the items (e.g. who is logged in); clicks inside it do not close the menu. */ header?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title}
        className={`flex items-center rounded hover:bg-slate-100 ${buttonClassName} ${open ? "bg-slate-100" : ""}`}
      >
        {label}
      </button>
      {open && (
        <div className={`z-40 rounded-md border border-slate-200 bg-white py-1 shadow-lg ${narrow ? "scroll-thin fixed inset-x-2 top-12 max-h-[calc(100dvh-4rem)] overflow-y-auto whitespace-normal" : `absolute top-full mt-1 min-w-52 ${align === "right" ? "right-0" : "left-0"}`}`}>
          {header}
          <MenuItems entries={entries} onPick={() => setOpen(false)} inline={narrow} depth={0} />
        </div>
      )}
    </div>
  );
}

type ItemsProps = { entries: MenuEntry[]; onPick: () => void; /** Submenus expand in place (narrow screens). */ inline: boolean; depth: number };

export function MenuItems({ entries, onPick, inline, depth }: ItemsProps) {
  const indent = { paddingLeft: `${0.75 + depth * 0.75}rem` };
  return (
    <>
      {entries.map((e, i) =>
        e.type === "separator" ? (
          <div key={i} className="my-1 border-t border-slate-200" />
        ) : e.type === "submenu" ? (
          inline ? <InlineSubMenu key={i} entry={e} onPick={onPick} depth={depth} /> : <SubMenu key={i} entry={e} onPick={onPick} />
        ) : (
          <button
            key={i}
            type="button"
            disabled={e.disabled}
            onClick={() => { onPick(); e.onClick(); }}
            style={indent}
            className={`flex w-full items-center gap-2 pr-3 text-left text-sm hover:bg-slate-100 disabled:opacity-40 ${inline ? "py-2" : "py-1.5"}`}
          >
            <span className="w-3 text-blue-600">{e.checked ? "✓" : ""}</span>
            {e.label}
          </button>
        ),
      )}
    </>
  );
}

/** Narrow-screen submenu: tap to expand its items below it (indented), tap again to fold. */
function InlineSubMenu({ entry, onPick, depth }: { entry: Extract<MenuEntry, { type: "submenu" }>; onPick: () => void; depth: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        disabled={entry.disabled}
        onClick={() => setOpen((o) => !o)}
        style={{ paddingLeft: `${0.75 + depth * 0.75}rem` }}
        className={`flex w-full items-center gap-2 py-2 pr-3 text-left text-sm hover:bg-slate-100 disabled:opacity-40 ${open ? "bg-slate-50 font-medium" : ""}`}
      >
        <span className="w-3" />
        <span className="flex-1">{entry.label}</span>
        <span className={`text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}>▸</span>
      </button>
      {open && !entry.disabled && <MenuItems entries={entry.items} onPick={onPick} inline depth={depth + 1} />}
    </div>
  );
}

function SubMenu({ entry, onPick }: { entry: Extract<MenuEntry, { type: "submenu" }>; onPick: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOpen(false); }}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={entry.disabled}
        onClick={() => setOpen(true)}
        className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-slate-100 disabled:opacity-40 ${open ? "bg-slate-100" : ""}`}
      >
        <span className="w-3" />
        <span className="flex-1">{entry.label}</span>
        <span className="text-slate-400">▸</span>
      </button>
      {open && !entry.disabled && (
        <div className="absolute left-full top-0 z-50 min-w-40 rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          <MenuItems entries={entry.items} onPick={onPick} inline={false} depth={0} />
        </div>
      )}
    </div>
  );
}

/**
 * A menu at a screen position (right-click / "⋯" button). Rendered `fixed`, so scrolling panels do not clip it; it is
 * kept inside the window and closes on outside click, Escape, scroll or resize.
 */
export function ContextMenu({ x, y, entries, onClose }: { x: number; y: number; entries: MenuEntry[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({ left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)), top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) });
    }
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const scroll = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [x, y, onClose]);
  return (
    <div ref={ref} role="menu" style={pos} className="fixed z-50 min-w-48 rounded-md border border-slate-200 bg-white py-1 shadow-lg" onContextMenu={(e) => e.preventDefault()}>
      <MenuItems entries={entries} onPick={onClose} inline={false} depth={0} />
    </div>
  );
}
