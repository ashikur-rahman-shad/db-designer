"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A small panel at a screen position (a right-click). `fixed`, so scrolling panels never clip it; kept inside the
 * window, and closed by a press outside, Escape, a scroll or a resize — the same rules as the plain context menu
 * next door in `MenuDropdown`, which shows a list of commands where this one holds whatever it is given.
 *
 * It closes on *pointerdown* outside rather than click, so the press that dismisses it also does its usual thing
 * (selecting another table, say) instead of being swallowed.
 */
export function PointerPopover({
  x, y, onClose, label, className = "", children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  /** Accessible name of the panel. */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Starts off-screen: the first paint measures the panel, the second puts it where it fits.
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({
        left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
        top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
      });
    }
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    const scroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [x, y, onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      style={pos ?? { left: -9999, top: -9999 }}
      className={`fixed z-50 rounded-lg border border-slate-200 bg-white p-2.5 shadow-xl ${className}`}
      // Presses inside belong to the panel: they must not reach the canvas behind it.
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
}
