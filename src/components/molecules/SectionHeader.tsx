import type { ReactNode } from "react";

/** Heading of a collapsible panel section: the chevron + title toggle it; `actions` sit on the right. */
export function SectionHeader({ title, open, onToggle, count, actions }: {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Shown after the title (e.g. number of items). */
  count?: number;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={open ? `Collapse ${title}` : `Expand ${title}`}
        className="-ml-1 flex items-center gap-1 rounded px-1 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500 hover:bg-slate-100 hover:text-slate-700"
      >
        <span className={`inline-block w-3 text-[10px] transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
        {title}
        {count !== undefined && <span className="font-normal normal-case text-slate-400">({count})</span>}
      </button>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}
