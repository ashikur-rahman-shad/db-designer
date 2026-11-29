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

export function MenuDropdown({ label, entries, ariaLabel, title }: { label: ReactNode; entries: MenuEntry[]; ariaLabel?: string; title?: string }) {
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
        className={`flex items-center rounded px-2 py-1 text-sm hover:bg-slate-100 ${open ? "bg-slate-100" : ""}`}
      >
        {label}
      </button>
      {open && (
        <div className={`z-40 rounded-md border border-slate-200 bg-white py-1 shadow-lg ${narrow ? "scroll-thin fixed inset-x-2 top-12 max-h-[calc(100dvh-4rem)] overflow-y-auto whitespace-normal" : "absolute left-0 top-full mt-1 min-w-52"}`}>
          <MenuItems entries={entries} onPick={() => setOpen(false)} inline={narrow} depth={0} />
        </div>
      )}
    </div>
  );
}

type ItemsProps = { entries: MenuEntry[]; onPick: () => void; /** Submenus expand in place (narrow screens). */ inline: boolean; depth: number };

function MenuItems({ entries, onPick, inline, depth }: ItemsProps) {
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
