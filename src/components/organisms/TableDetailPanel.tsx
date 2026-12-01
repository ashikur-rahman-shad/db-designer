"use client";
import { useEffect, useState, type ReactNode } from "react";
import { HEADER_H, tableLayout, type TableLayout } from "@/domain/layout";
import { GRID } from "@/domain/factory";
import { allColumns, allGroups, findColumn, groupPath, hasItem, locateItem } from "@/domain/model";
import { columnMatches, groupMatches, normalizeQuery, tableNameMatches } from "@/domain/search";
import type { TableItem } from "@/domain/types";
import { buildTableMarkdown } from "@/lib/dataDictionary";
import { useEditor, type InsertPlace, useReadOnly } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { DummyDataGrid } from "./DummyDataGrid";
import { ExportSqlModal } from "./ExportSqlModal";
import { ColumnRowEditor, GroupRowEditor, TableHeaderEditor } from "./InlineRowEditor";
import { RowGutters, TABLE_EDIT_ID } from "./RowGutters";
import { TableCard, type CardField, type CardTarget } from "./TableCard";

/**
 * Shows one table with everything: all columns, expanded groups, attributes and descriptions, regardless of view settings.
 * It fills the canvas area (below the top header) and is not modal: the Properties panel next to it stays usable, and
 * clicking a column or group in the table selects it there. Double-clicking a column or group edits it in place.
 */
/**
 * Keeps only the columns / groups matching `q` (see the rules in domain/search). `keepId` (the row being edited)
 * stays, so editing its name does not make it disappear.
 */
function filterItems(items: TableItem[], q: string, keepId?: string): TableItem[] {
  const out: TableItem[] = [];
  for (const it of items) {
    if (it.kind === "column") {
      if (it.id === keepId || columnMatches(it, q)) out.push(it);
    } else {
      const inner = filterItems(it.items, q, keepId);
      // A group that matches itself but has no matching content is shown alone.
      if (inner.length > 0 || it.id === keepId || groupMatches(it, q)) out.push({ ...it, items: inner });
    }
  }
  return out;
}

const svg = (children: ReactNode, w = 16) => (
  <svg width={w} height="16" viewBox={`0 0 ${w === 16 ? 24 : 36} 24`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Toolbar icons of the table view (each button keeps its words in `title` / `aria-label`). */
/**
 * The layout with row `id` grown to at least `h` px (the inline editor), and the rows below moved down.
 * For TABLE_EDIT_ID the header grows (by `delta` = the header height minus HEADER_H) and every row moves down.
 */
function growRow(layout: TableLayout, id: string, h: number): TableLayout {
  if (id === TABLE_EDIT_ID) {
    const delta = Math.max(0, Math.ceil(h / GRID) * GRID - HEADER_H);
    return { ...layout, rows: layout.rows.map((r) => ({ ...r, top: r.top + delta })), height: layout.height + delta };
  }
  const i = layout.rows.findIndex((r) => r.id === id);
  if (i < 0) return layout;
  const delta = Math.max(0, Math.ceil(h / GRID) * GRID - layout.rows[i].height);
  if (!delta) return layout;
  const rows = layout.rows.map((r, k) => (k === i ? { ...r, height: r.height + delta } : k > i ? { ...r, top: r.top + delta } : r));
  return { ...layout, rows, height: layout.height + delta };
}

const ICONS = {
  // Chevrons pointing together / apart.
  collapse: svg(<path d="m7 20 5-5 5 5M7 4l5 5 5-5" />),
  unfold: svg(<path d="m7 15 5 5 5-5M7 9l5-5 5 5" />),
  check: svg(<path d="M20 6 9 17l-5-5" />),
  // The Markdown mark: "M" and a down arrow in a rounded box.
  markdown: svg(<><rect x="2" y="5" width="32" height="14" rx="2" /><path d="M7 15V9l3 3 3-3v6M24 9v6m-3-3 3 3 3-3" /></>, 24),
  close: svg(<path d="M18 6 6 18M6 6l12 12" />),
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
    setCollapsed(t ? allGroups(t).map((g) => g.id) : []);
  }
  // Row edited in place (double-click), the cell to focus first, and the editor's natural height.
  const [editing, setEditing] = useState<{ kind: "table" | "column" | "group"; id: string; field?: CardField } | null>(null);
  // A row is being dragged (room is left below the table for the "end of the table" drop zone).
  const [dragging, setDragging] = useState(false);
  const [editorH, setEditorH] = useState(0);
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
  // Read-only (View mode, an old version): the table is shown, folded and searched, but never edited or rearranged.
  const readOnly = useReadOnly();
  const tab = useEditor((s) => s.detailTab);
  // Left indent of a group's content, per nesting level (a setting).
  const indent = useEditor((s) => s.settings.groupIndent);
  const table = data.tables.find((t) => t.id === id);

  // Opening a table selects it, so the Properties panel shows it right away.
  useEffect(() => {
    if (!id) return;
    const sel = useEditor.getState().selection;
    const inThis = sel && ((sel.type === "table" && sel.id === id) || ((sel.type === "column" || sel.type === "group") && sel.tableId === id));
    if (!inThis) useEditor.getState().select({ type: "table", id });
    setCopied(false);
    setEditing(null);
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

  // The edited column / group was deleted (or undone away): stop editing.
  const editedExists = !!editing && !!table && (editing.id === TABLE_EDIT_ID || hasItem(table, editing.id));
  useEffect(() => {
    if (editing && (!editedExists || readOnly)) setEditing(null);
  }, [editing, editedExists, readOnly]);

  if (!table) return null;

  const name = (tid: string, cid: string) => {
    const t = data.tables.find((x) => x.id === tid);
    return `${t?.name ?? "?"}.${findColumn(t, cid)?.name ?? "?"}`;
  };
  const group = data.tableGroups.find((g) => g.id === table.groupId);
  const columnGroups = allGroups(table);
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
  const found = q ? filterItems(table.items, q, editing?.id) : table.items;
  const shownTable = q && (found.length > 0 || !tableNameMatches(table, q)) ? { ...table, items: found } : table;
  // Responsive: the table sizes to its content, with descriptions up to 640px wide on large screens. When that is
  // wider than the view, only the description column narrows (its text wraps onto more lines) until the table fits,
  // but never below 200px: on screens too narrow even for that (phones), the view scrolls sideways instead of
  // squeezing names and types into unreadable slivers.
  // While a column is edited, the name and type cells get enough room for their inputs.
  const minWidths = editing?.kind === "column" ? { name: 150, type: 130 } : undefined;
  const layoutOpts = { viewMode: "full", hideGroups: false, showDescriptions: true, showAttributes: true, expandAll: true, detail: true, refs, descriptionStyle: "column", collapsedIds: q ? [] : collapsed, minWidths, indent } as const;
  const layoutWith = (maxDescWidth: number) => tableLayout(data, { ...shownTable, autoWidth: true }, { ...layoutOpts, maxDescWidth });
  const natural = layoutWith(640);
  const overflow = avail > 0 ? natural.width - avail : 0;
  // The table width is rounded up to the 10px grid, hence the extra 10.
  const fitted = overflow > 0 && natural.cols.desc > 0 ? layoutWith(Math.max(200, natural.cols.desc - overflow - 10)) : natural;
  const layout = editing ? growRow(fitted, editing.id, editorH) : fitted;
  const headerHeight = editing?.id === TABLE_EDIT_ID ? HEADER_H + Math.max(0, Math.ceil(editorH / GRID) * GRID - HEADER_H) : HEADER_H;
  /**
   * Where the toolbar's "+ Column" / "+ Column group" put the new row: right below the selected column (in its group),
   * first in the selected group (right below its header line), else at the end of the table. That group and the groups
   * around it unfold.
   */
  const selectedItem = selectedId ? locateItem(table, selectedId) : null;
  const selectedNode = selectedItem?.list[selectedItem.index];
  const insertAt = (): { container: string | null; place: InsertPlace } => {
    const p: { container: string | null; place: InsertPlace } = !selectedNode ? { container: null, place: "end" }
      : selectedNode.kind === "group" ? { container: selectedNode.id, place: "start" }
      : { container: selectedItem!.parent?.id ?? null, place: { after: selectedNode.id } };
    if (p.container) {
      const open = new Set([p.container, ...groupPath(table, p.container).map((g) => g.id)]);
      setCollapsed((cur) => cur.filter((x) => !open.has(x)));
    }
    return p;
  };
  const placeText = !selectedNode ? "at the end of the table"
    : selectedNode.kind === "group" ? `at the top of the group “${selectedNode.name}”`
    : `below the column “${selectedNode.name}”`;
  const startEdit = (kind: "column" | "group", eid: string, field?: CardField) => {
    if (readOnly) return;
    useEditor.getState().select({ type: kind, tableId: table.id, id: eid });
    // The double-click on a group row also toggled it (twice, or once when the second click selected text):
    // show it unfolded, with its columns, while it is edited. The groups around the edited row open too.
    const open = new Set([...(kind === "group" ? [eid] : []), ...groupPath(table, eid).map((g) => g.id)]);
    if (open.size) setCollapsed((cur) => cur.filter((x) => !open.has(x)));
    setEditorH(0);
    setEditing({ kind, id: eid, field });
  };
  const edit = (t: CardTarget, field?: CardField) => {
    if (readOnly) return;
    if (t.kind !== "table") return startEdit(t.kind, t.id, field);
    useEditor.getState().select({ type: "table", id: table.id });
    setEditorH(0);
    setEditing({ kind: "table", id: TABLE_EDIT_ID });
  };
  const stopEdit = () => setEditing(null);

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
      {/* Clicking the bar (not one of its buttons / inputs) selects the whole table in the Properties panel. */}
      <div
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button, a, input, select, textarea, label, [role=tab]")) return;
          if (window.getSelection()?.toString()) return; // selecting the name to copy it
          useEditor.getState().select({ type: "table", id: table.id });
        }}
        title="Click to show the table's properties"
        className="flex shrink-0 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 bg-white px-4 py-2"
      >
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
          {/* New rows go below the selection (see `insertAt`) and open for editing right away. */}
          {!readOnly && <>
          <Button size="sm" onClick={() => { const p = insertAt(); startEdit("column", useEditor.getState().addColumn(table.id, p.container, p.place), "name"); }} title={`Add a column ${placeText} and edit it`}>+ Column</Button>
          <Button size="sm" onClick={() => { const p = insertAt(); startEdit("group", useEditor.getState().addGroup(table.id, p.container, p.place)); }} title={`Add a column group ${placeText} and edit it`}>+ Column group</Button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
          </>}
          {canCollapse && <Button size="sm" onClick={() => setCollapsed(columnGroups.map((g) => g.id))} title="Collapse all column groups" aria-label="Collapse all column groups">{ICONS.collapse}</Button>}
          {canUnfold && <Button size="sm" onClick={() => setCollapsed([])} title="Unfold all column groups" aria-label="Unfold all column groups">{ICONS.unfold}</Button>}
          {(canCollapse || canUnfold) && <span className="mx-1 h-5 w-px bg-slate-200" />}
          <Button size="sm" onClick={copyMarkdown} title="Copy the Markdown of this table (as in the data dictionary)">{copied ? ICONS.check : ICONS.markdown}<span className="sr-only">{copied ? "Copied" : "Copy Markdown"}</span></Button>
          <Button size="sm" onClick={() => setSqlOpen(true)} title="Export this table and its foreign keys as SQL" aria-label="Export SQL">{ICONS.database}</Button>
        </div>}
        <Button size="sm" className="ml-auto" onClick={() => useEditor.getState().openDetail(null)} title="Close the table view (Esc)" aria-label="Close the table view">{ICONS.close}</Button>
      </div>
      {tab === "data" ? (
        <div className="scroll-thin min-h-0 flex-1 overflow-auto p-4"><DummyDataGrid table={table} /></div>
      ) : (
            <div ref={setScrollEl} className="scroll-thin min-h-0 flex-1 overflow-auto px-4 py-2 sm:py-4">
        {q && shownTable.items.length === 0 && <p className="mb-3 text-center text-sm text-slate-500">No column or group matches “{query.trim()}”.</p>}
        <div className={`relative mx-auto w-fit ${dragging ? "mb-16" : ""}`}>
        <div>
          <TableCard
            table={shownTable} totalColumns={allColumns(table).length} layout={layout} highlight={q} toggleWholeRow selectedId={selectedId} indent={indent} cards
            onSelect={(t) => {
              // Group rows both select and toggle; the Properties panel follows the selection.
              useEditor.getState().select(t.kind === "table" ? { type: "table", id: table.id } : { type: t.kind, tableId: table.id, id: t.id });
            }}
            onToggleGroup={(gid, c) => setCollapsed((cur) => (c ? [...cur, gid] : cur.filter((x) => x !== gid)))}
            onEdit={readOnly ? undefined : edit}
            editingId={editing?.id}
            renderEditor={(row, grid) => row.type === "group"
              ? <GroupRowEditor key={row.id} table={table} groupId={row.id} onDone={stopEdit} onHeight={setEditorH} onEditColumn={(cid) => startEdit("column", cid, "name")} />
              : <ColumnRowEditor key={row.id} table={table} columnId={row.id} grid={grid} focus={editing?.field} onDone={stopEdit} onHeight={setEditorH} />}
            headerEditor={editing?.id === TABLE_EDIT_ID ? <TableHeaderEditor table={table} onDone={stopEdit} onHeight={setEditorH} onEditColumn={(cid) => startEdit("column", cid, "name")} /> : undefined}
            headerHeight={headerHeight}
          />
        </div>
        {!readOnly && <RowGutters
          items={shownTable.items} layout={layout} indent={indent} scrollEl={scrollEl} editingId={editing?.id ?? null}
          onDone={stopEdit} onDragChange={setDragging}
          onMove={(d, p) => {
            const st = useEditor.getState();
            st.moveNode(table.id, d.id, p.container, p.before);
            // Dropped into a folded group: unfold it (and the groups around it), so the row is seen in its new place.
            if (p.container) {
              const open = new Set([p.container, ...groupPath(table, p.container).map((g) => g.id)]);
              setCollapsed((cur) => cur.filter((x) => !open.has(x)));
            }
            st.select({ type: d.type, tableId: table.id, id: d.id });
          }}
        />}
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
