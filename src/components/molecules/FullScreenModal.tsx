"use client";
import { useEffect, type ReactNode } from "react";
import { IconButton } from "../atoms/IconButton";

/** Full-viewport dialog with a title bar: back arrow on the left, actions slot + close icon on the right. */
export function FullScreenModal({
  title, onClose, actions, children,
}: { title: string; onClose: () => void; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-white">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 px-4">
        <button type="button" onClick={onClose} className="shrink-0 rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100" title="Back to the design" aria-label="Back to the design">←</button>
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="ml-auto flex items-center gap-2">
          {actions}
          <IconButton onClick={onClose} title="Close (Esc)" aria-label="Close">✕</IconButton>
        </div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-slate-50">{children}</div>
    </div>
  );
}
