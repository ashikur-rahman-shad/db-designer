"use client";
import { useEffect, useState, type ReactNode } from "react";
import { tableLayout } from "@/domain/layout";
import { allColumns, findColumn } from "@/domain/model";
import { columnMatches, groupMatches, normalizeQuery, tableNameMatches } from "@/domain/search";
import type { TableItem } from "@/domain/types";
import { buildTableMarkdown } from "@/lib/dataDictionary";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { DummyDataGrid } from "./DummyDataGrid";
import { ExportSqlModal } from "./ExportSqlModal";
import { TableCard } from "./TableCard";

/**
 * Shows one table with everything: all columns, expanded groups, attributes and descriptions, regardless of view settings.
 * It fills the canvas area (below the top header) and is not modal: the Properties panel next to it stays usable, and
 * clicking a column or group in the table selects it there.
 */
/** Keeps only the columns / groups matching `q` (see the rules in domain/search). */
function filterItems(items: TableItem[], q: string): TableItem[] {
  const out: TableItem[] = [];
  for (const it of items) {
    if (it.kind === "column") {
      if (columnMatches(it, q)) out.push(it);
    } else {
      const cols = it.columns.filter((c) => columnMatches(c, q));
      // A group that matches itself but has no matching column is shown alone.
      if (cols.length > 0 || groupMatches(it, q)) out.push({ ...it, columns: cols });
    }
  }
  return out;
}

const svg = (children: ReactNode, w = 16) => (
  <svg width={w} height="16" viewBox={`0 0 ${w === 16 ? 24 : 36} 24`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Toolbar icons of the table view (each button keeps its words in `title` / `aria-label`). */
const ICONS = {
  // Chevrons pointing together / apart.
  collapse: svg(<path d="m7 20 5-5 5 5M7 4l5 5 5-5" />),
  unfold: svg(<path d="m7 15 5 5 5-5M7 9l5-5 5 5" />),
  check: svg(<path d="M20 6 9 17l-5-5" />),
  // The Markdown mark: "M" and a down arrow in a rounded box.
  markdown: svg(<><rect x="2" y="5" width="32" height="14" rx="2" /><path d="M7 15V9l3 3 3-3v6M24 9v6m-3-3 3 3 3-3" /></>, 24),
  database: svg(<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>),
};

export function TableDetailPanel() {
  const id = useEditor((s) => s.detailTableId);
  const data = useEditor((s) => s.data);
  const selection = useEditor((s) => s.selection);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  // Column groups start collapsed whenever a table is opened (adjusted during render to avoid a flash of the expanded state).
  const [initFor, setInitFor] = useState<string | null>(null);
  if (id !== initFor) {
    setInitFor(id);
    const t = data.tables.find((x) => x.id === id);
    setCollapsed(t ? t.items.filter((i) => i.kind === "group").map((g) => g.id) : []);
  }
  const [copied, setCopied] = useState(false);
  // Short notice at the bottom of the view (e.g. "Markdown copied"); `ok: false` shows it as an error.
  const [notice, setNotice] = useState<{ text: string; ok: boolean; key: number } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2000);
    return () => clearTimeout(t);
  }, [notice]);
  const [sqlOpen, setSqlOpen] = useState(false);
  // Width the table may use (the scroll area minus its padding), followed as the window or the side panels resize.
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [avail, setAvail] = useState(0);
  useEffect(() => {
    if (!scrollEl) return;
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(scrollEl);
      setAvail(Math.floor(scrollEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)));
    });
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [scrollEl]);
  const query = useEditor((s) => s.search);
  const tab = useEditor((s) => s.detailTab);
  const table = data.tables.find((t) => t.id === id);

  // Opening a table selects it, so the Properties panel shows it right away.
  useEffect(() => {
    if (!id) return;
    const sel = useEditor.getState().selection;
    const inThis = sel && ((sel.type === "table" && sel.id === id) || ((sel.type === "column" || sel.type === "group") && sel.tableId === id));
    if (!inThis) useEditor.getState().select({ type: "table", id });
    setCopied(false);
  }, [id]);

  // Escape closes the view, unless a dialog or a text field has the focus.
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[role=dialog]")) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      useEditor.getState().openDetail(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id]);

  if (!table) return null;

  const name = (tid: string, cid: string) => {
    const t = data.tables.find((x) => x.id === tid);
    return `${t?.name ?? "?"}.${findColumn(t, cid)?.name ?? "?"}`;
  };
  const group = data.tableGroups.find((g) => g.id === table.groupId);
  const columnGroups = table.items.filter((i) => i.kind === "group");
  const outgoing = data.relationships.filter((r) => r.fromTableId === table.id);
  const incoming = data.relationships.filter((r) => r.toTableId === table.id && r.fromTableId !== table.id);
  const refs = Object.fromEntries(outgoing.map((r) => [r.fromColumnId, name(r.toTableId, r.toColumnId)]));
  const selectedId = selection && (selection.type === "column" || selection.type === "group") && selection.tableId === table.id ? selection.id : null;

  const q = normalizeQuery(query);
  // Each button shows only when it would change something. While searching, every group is shown unfolded, so neither applies.
  const foldedCount = q ? 0 : columnGroups.filter((g) => collapsed.includes(g.id)).length;
  const canCollapse = !q && foldedCount < columnGroups.length;
  const canUnfold = foldedCount > 0;
  // Only matching columns / groups are shown; a table matched by name alone shows everything.
  const found = q ? filterItems(table.items, q) : table.items;
  const shownTable = q && (found.length > 0 || !tableNameMatches(table, q)) ? { ...table, items: found } : table;
  // Responsive: the table sizes to its content, with descriptions up to 640px wide on large screens. When that is
  // wider than the view, only the description column narrows (its text wraps onto more lines) until the table fits,
  // but never below 200px: on screens too narrow even for that (phones), the view scrolls sideways instead of
  // squeezing names and types into unreadable slivers.
  const layoutOpts = { viewMode: "full", hideGroups: false, showDescriptions: true, showAttributes: true, expandAll: true, detail: true, refs, descriptionStyle: "column", collapsedIds: q ? [] : collapsed } as const;
  const layoutWith = (maxDescWidth: number) => tableLayout(data, { ...shownTable, autoWidth: true }, { ...layoutOpts, maxDescWidth });
  const natural = layoutWith(640);
  const overflow = avail > 0 ? natural.width - avail : 0;
  // The table width is rounded up to the 10px grid, hence the extra 10.
  const layout = overflow > 0 && natural.cols.desc > 0 ? layoutWith(Math.max(200, natural.cols.desc - overflow - 10)) : natural;

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildTableMarkdown(data, table.id));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      setNotice({ text: `Markdown of “${table.name}” copied to the clipboard`, ok: true, key: Date.now() });
    } catch {
      setNotice({ text: "Could not copy the Markdown to the clipboard", ok: false, key: Date.now() });
    }
  };

  return (
    <section aria-label={`Table ${table.name}`} className="absolute inset-0 z-20 flex flex-col bg-slate-50">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 bg-white px-4 py-2">
        <h2 className="text-base font-semibold">Table: {table.name}</h2>
        <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600" title="Number of columns in this table (all groups included)">
          {allColumns(table).length} {allColumns(table).length === 1 ? "column" : "columns"}
        </span>
        {group && <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600" title={group.description}>Table group: <b>{group.name}</b></span>}
        <div role="tablist" className="flex rounded-md border border-slate-300 p-0.5 text-xs">
          {(["structure", "data"] as const).map((k) => (
            <button
              key={k} type="button" role="tab" aria-selected={tab === k}
              onClick={() => useEditor.getState().setDetailTab(k)}
              className={`rounded px-2 py-0.5 font-medium ${tab === k ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {k === "structure" ? "Structure" : `Dummy data (${(table.dummyRows ?? []).length})`}
            </button>
          ))}
        </div>
        {tab === "structure" && <div className="flex flex-wrap items-center gap-2">
          {canCollapse && <Button size="sm" onClick={() => setCollapsed(columnGroups.map((g) => g.id))} title="Collapse all column groups" aria-label="Collapse all column groups">{ICONS.collapse}</Button>}
          {canUnfold && <Button size="sm" onClick={() => setCollapsed([])} title="Unfold all column groups" aria-label="Unfold all column groups">{ICONS.unfold}</Button>}
          {(canCollapse || canUnfold) && <span className="mx-1 h-5 w-px bg-slate-200" />}
          <Button size="sm" onClick={copyMarkdown} title="Copy the Markdown of this table (as in the data dictionary)">{copied ? ICONS.check : ICONS.markdown}<span className="sr-only">{copied ? "Copied" : "Copy Markdown"}</span></Button>
          <Button size="sm" onClick={() => setSqlOpen(true)} title="Export this table and its foreign keys as SQL" aria-label="Export SQL">{ICONS.database}</Button>
        </div>}
      </div>
      {tab === "data" ? (
        <div className="scroll-thin min-h-0 flex-1 overflow-auto p-4"><DummyDataGrid table={table} /></div>
      ) : (
      <div ref={setScrollEl} className="scroll-thin min-h-0 flex-1 overflow-auto p-2 sm:p-4">
        {q && shownTable.items.length === 0 && <p className="mb-3 text-center text-sm text-slate-500">No column or group matches “{query.trim()}”.</p>}
        <div className="mx-auto w-fit rounded-md shadow ring-1 ring-slate-300">
          <TableCard
            table={shownTable} totalColumns={allColumns(table).length} layout={layout} highlight={q} toggleWholeRow selectedId={selectedId}
            onSelect={(t) => {
              // Group rows both select and toggle; the Properties panel follows the selection.
              useEditor.getState().select(t.kind === "table" ? { type: "table", id: table.id } : { type: t.kind, tableId: table.id, id: t.id });
            }}
            onToggleGroup={(gid, c) => setCollapsed((cur) => (c ? [...cur, gid] : cur.filter((x) => x !== gid)))}
          />
        </div>
        {(outgoing.length > 0 || incoming.length > 0) && (
          <div className="mx-auto mt-4 w-fit space-y-1 text-xs text-slate-600">
            {outgoing.map((r) => (
              <p key={r.id} className="mono">{name(r.fromTableId, r.fromColumnId)} → {name(r.toTableId, r.toColumnId)}{r.label ? ` (${r.label})` : ""} · on delete {r.onDelete.toLowerCase()}</p>
            ))}
            {incoming.map((r) => (
              <p key={r.id} className="mono">{name(r.fromTableId, r.fromColumnId)} → {name(r.toTableId, r.toColumnId)}{r.label ? ` (${r.label})` : ""} <span className="text-slate-400">(referenced by)</span></p>
            ))}
          </div>
        )}
      </div>
      )}
      <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
        {notice && (
          <div key={notice.key} className={`flex max-w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-white shadow-lg ${notice.ok ? "bg-slate-800" : "bg-red-600"}`}>
            {notice.ok && <span className="text-emerald-400">{ICONS.check}</span>}
            <span className="truncate">{notice.text}</span>
          </div>
        )}
      </div>
      {sqlOpen && <ExportSqlModal tableId={table.id} onClose={() => setSqlOpen(false)} />}
    </section>
  );
}
