export function FolderIcon({ open = false, className = "h-4 w-4" }: { open?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`${className} shrink-0 text-amber-500`} fill="currentColor" aria-hidden>
      {open ? (
        <path d="M2 5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1H6.5a2 2 0 0 0-1.9 1.4L2.3 16A2 2 0 0 1 2 15V5Zm3.6 4.6A1 1 0 0 1 6.5 9H18a1 1 0 0 1 1 1.3l-1.6 5.3a2 2 0 0 1-1.9 1.4H3.4l2.2-7.4Z" />
      ) : (
        <path d="M2 5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5Z" />
      )}
    </svg>
  );
}

/** A database design: a filled database cylinder (matches the filled folder icon). */
export function DiagramIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`${className} shrink-0`} aria-hidden>
      <path className="fill-blue-500" d="M3 4.75C3 3.23 6.13 2 10 2s7 1.23 7 2.75v10.5C17 16.77 13.87 18 10 18s-7-1.23-7-2.75V4.75Z" />
      <ellipse className="fill-blue-300" cx="10" cy="4.75" rx="7" ry="2.75" />
      <path className="stroke-white/80" fill="none" strokeWidth="1.1" strokeLinecap="round" d="M3 8.5c0 1.52 3.13 2.75 7 2.75s7-1.23 7-2.75M3 12.25c0 1.52 3.13 2.75 7 2.75s7-1.23 7-2.75" />
    </svg>
  );
}

export function HomeIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`${className} shrink-0 text-slate-500`} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M3 9.5 10 3l7 6.5V17a1 1 0 0 1-1 1h-4v-5H8v5H4a1 1 0 0 1-1-1V9.5Z" />
    </svg>
  );
}

const ICONS = {
  grid: <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>,
  list: <><path d="M7 5h10M7 10h10M7 15h10" /><path d="M3 5h1M3 10h1M3 15h1" /></>,
  tree: <><path d="M4 3v12a2 2 0 0 0 2 2h1M4 9h3" /><rect x="9" y="6.5" width="8" height="5" rx="1" /><rect x="9" y="14.5" width="8" height="5" rx="1" transform="translate(0 -1.5)" /></>,
  newFile: <><path d="M11 3H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8l-5-5Z" /><path d="M11 3v5h5M10 10.5v4M8 12.5h4" /></>,
  newFolder: <><path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h3.5l2 2H16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9Z" /><path d="M10 8.5v5M7.5 11h5" /></>,
  collapse: <><rect x="3" y="3" width="14" height="14" rx="2" /><path d="M7 10h6" /></>,
  sidebar: <><rect x="2.5" y="3.5" width="15" height="13" rx="1.5" /><path d="M7.5 3.5v13" /></>,
  back: <path d="M12 4.5 6.5 10l5.5 5.5" />,
  more: <><circle cx="5" cy="10" r="1" fill="currentColor" /><circle cx="10" cy="10" r="1" fill="currentColor" /><circle cx="15" cy="10" r="1" fill="currentColor" /></>,
};

/** Small line icons for toolbar buttons. */
export function UiIcon({ name, className = "h-4 w-4" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

/** Small badge for an item with sharing settings of its own: people (shared), a globe (public) or a lock (private). */
export function ShareBadge({ state }: { state: "private" | "shared" | "public" | null }) {
  if (!state) return null;
  const title = state === "public" ? "Public: anyone with the link" : state === "shared" ? "Shared with others" : "Private (set on this item)";
  return (
    <span title={title} aria-label={title} className="inline-flex shrink-0 text-slate-400">
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
        {state === "public" ? (
          <><circle cx="10" cy="10" r="7.25" /><path d="M2.75 10h14.5M10 2.75c2 2.1 3 4.5 3 7.25s-1 5.15-3 7.25c-2-2.1-3-4.5-3-7.25s1-5.15 3-7.25Z" /></>
        ) : state === "shared" ? (
          <><circle cx="7.5" cy="7" r="2.75" /><path d="M2.5 16.5c.5-2.8 2.5-4.25 5-4.25s4.5 1.45 5 4.25" /><path d="M12.75 4.6a2.6 2.6 0 0 1 0 4.8M14.5 12.4c1.6.5 2.7 1.85 3 4.1" /></>
        ) : (
          <><rect x="4.5" y="9" width="11" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></>
        )}
      </svg>
    </span>
  );
}
