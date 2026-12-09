"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  allDesigns, allFolderNodes, buildFolderTree, countDesigns, filterFolderTree, findFolderNode, folderAncestors, folderPath,
  isWithin, orderEntries, sortDesigns, type DesignSort, type FolderNode, type TreeEntry,
} from "@/domain/folderTree";
import {
  allows, designHref as designHrefOf, folderHref, nodeKey, resolveSegments, type Access, type FilesData, type NodeType, type SessionUser,
} from "@/domain/access";
import type { DesignMeta, DesignSummary, Folder } from "@/domain/types";
import { normalizeViewOptions, type ViewOptions } from "@/domain/viewOptions";
import { DEFAULT_HOME_PREFS, loadHomePrefs, saveHomePrefs, SIDEBAR_MAX, SIDEBAR_MIN, type HomeLayout, type HomePrefs } from "@/lib/homePrefs";
import { saveViewOptions } from "@/lib/viewOptionsApi";
import { Button } from "../atoms/Button";
import { SelectInput } from "../atoms/SelectInput";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { DesignMetaForm } from "../molecules/DesignMetaForm";
import { Field } from "../molecules/Field";
import { ContextMenu, type MenuEntry } from "../molecules/MenuDropdown";
import { Modal } from "../molecules/Modal";
import { ViewOptionsFields } from "../molecules/ViewOptionsFields";
import { HomeMenuBar } from "../organisms/HomeMenuBar";
import { ImportModal } from "../organisms/ImportModal";
import { Breadcrumbs } from "../organisms/home/Breadcrumbs";
import { FolderSidebar } from "../organisms/home/FolderSidebar";
import { GridView } from "../organisms/home/GridView";
import { contextMenu, type HomeActions } from "../organisms/home/homeActions";
import { DropProvider, useDropTarget, type TreeItem } from "../organisms/home/homeDnd";
import { itemOf, keyOf, SelectionProvider, type ItemKey } from "../organisms/home/homeSelection";
import { FolderIcon, UiIcon } from "../organisms/home/icons";
import { ListView } from "../organisms/home/ListView";
import { MoveToFolderModal } from "../organisms/home/MoveToFolderModal";
import { ShareModal } from "../organisms/ShareModal";
import { TreeView } from "../organisms/home/TreeView";
import type { ViewItems } from "../organisms/home/views";

const EMPTY: DesignMeta = { name: "", shortDescription: "", longDescription: "" };

type Dialog =
  | { kind: "new"; folderId: string | null }
  | { kind: "edit"; design: DesignSummary }
  | { kind: "import"; folderId: string | null }
  | { kind: "settings" }
  | { kind: "newFolder"; parentId: string | null }
  | { kind: "renameFolder"; folder: Folder }
  | { kind: "moveDesign"; design: DesignSummary }
  | { kind: "moveFolder"; folder: Folder }
  | { kind: "moveSelection" }
  | { kind: "share"; nodeType: NodeType; id: string; name: string; href: string }
  | null;

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
/** Throws on an error response, with the server's message when it sent one. */
const ok = async (res: Response) => {
  if (!res.ok) {
    const body = await res.clone().json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error ?? `${res.status} ${res.statusText}`.trim());
  }
  return res;
};

const LAYOUTS: { id: HomeLayout; label: string }[] = [
  { id: "grid", label: "Grid" },
  { id: "list", label: "List" },
  { id: "tree", label: "Tree" },
];
const SORTS: { id: DesignSort; label: string }[] = [
  { id: "updated", label: "Last updated" },
  { id: "name", label: "Name" },
  { id: "tables", label: "Table count" },
  { id: "created", label: "Date created" },
];

export function DesignListTemplate({
  files, user, initialPrefs, viewOptions: initialView,
}: {
  /** One owner's files, as far as the current user may see them (see `accessRepository.files`). */
  files: FilesData;
  /** The logged-in user (null = a visitor following a public link). */
  user: SessionUser | null;
  /** From the prefs cookie (null on a first visit, or before the cookie existed). */
  initialPrefs: HomePrefs | null;
  viewOptions: ViewOptions;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const ownerId = files.owner.id;
  const [designs, setDesigns] = useState(files.designs);
  const [folders, setFolders] = useState(files.folders);
  /** designId → folderId, from the folder tree (designs themselves know nothing about folders). */
  const [placements, setPlacements] = useState(files.placements);
  /** What the user may do with each item ("folder:<id>" / "design:<id>"), and the items' own sharing state (owners only). */
  const [access, setAccess] = useState(files.access);
  const [sharing, setSharing] = useState(files.sharing);
  /** The owner (or the super admin) manages the tree: create, move, delete, share. */
  const canManage = !!user && (user.isAdmin || user.id === ownerId);
  const accessOf = (type: NodeType, id: string): Access | null => access[nodeKey(type, id)] ?? null;
  const rootLabel = user && user.id === ownerId ? "My files" : `${files.owner.name}’s files`;
  const folderOf = (designId: string): string | null => placements[designId] ?? null;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [form, setForm] = useState<DesignMeta>(EMPTY);
  const [folderName, setFolderName] = useState("");
  const [folderDescription, setFolderDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; entries: MenuEntry[] } | null>(null);
  const [prefs, setPrefs] = useState<HomePrefs>(initialPrefs ?? DEFAULT_HOME_PREFS);
  const [viewOptions, setViewOptions] = useState(initialView);
  /** Multi-selection (Ctrl/⌘+click, Shift+click, or checkboxes in select mode). Keys: "design:<id>" / "folder:<id>". */
  const [selected, setSelected] = useState<Set<ItemKey>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // The server already rendered with the cookie's prefs. Without a cookie (first visit, or prefs saved before the cookie
  // existed) fall back to localStorage once, and write the cookie so the next load renders right away. If the cookie had
  // to leave out the folded folders (too long), take them from localStorage.
  useEffect(() => {
    const stored = loadHomePrefs();
    if (!initialPrefs) { setPrefs(stored); saveHomePrefs(stored); }
    else if (!initialPrefs.collapsed.length && stored.collapsed.length) setPrefs((p) => ({ ...p, collapsed: stored.collapsed }));
  }, []);
  const updatePrefs = useCallback((patch: Partial<HomePrefs>) => {
    setPrefs((p) => { const next = { ...p, ...patch }; saveHomePrefs(next); return next; });
  }, []);

  const collapsed = useMemo(() => new Set(prefs.collapsed), [prefs.collapsed]);
  const toggle = (id: string) => updatePrefs({ collapsed: collapsed.has(id) ? prefs.collapsed.filter((x) => x !== id) : [...prefs.collapsed, id] });
  /** Opens a folder (and the folders above it) in the trees. */
  const reveal = (folderId: string | null, list = folders) => {
    const up = new Set(folderAncestors(list, folderId).map((f) => f.id));
    if (prefs.collapsed.some((id) => up.has(id))) updatePrefs({ collapsed: prefs.collapsed.filter((id) => !up.has(id)) });
  };

  // The open folder is in the address: /files/<owner>/<folder>/<sub folder>. Moving between folders only changes the
  // address (history.pushState, which Next's router follows), so it needs no request.
  const resolved = useMemo(
    () => resolveSegments(folders, designs, placements, pathname.split("/").filter(Boolean).slice(2)),
    [pathname, folders, designs, placements],
  );
  const current = resolved?.kind === "folder" ? resolved.id : null;
  const hrefOf = (folderId: string | null, list = folders) => folderHref(ownerId, list, folderId);
  const designHref = (d: { id: string; name: string }, places = placements) => designHrefOf(ownerId, folders, places, d);
  const go = (folderId: string | null, replace = false) => {
    const href = hrefOf(folderId);
    if (replace) window.history.replaceState(null, "", href); else window.history.pushState(null, "", href);
  };
  /** Folders visited before the current one (most recent last), for the back button. */
  const [history, setHistory] = useState<(string | null)[]>([]);
  const openFolder = (id: string | null) => {
    if (id !== current) { setHistory((h) => [...h, current].slice(-50)); go(id); }
    setQuery("");
  };
  /** Back to the previously viewed folder (skipping ones deleted since); without history, up to the parent folder. */
  const goBack = () => {
    const h = history.filter((id) => id === null || folders.some((f) => f.id === id));
    while (h.length && h[h.length - 1] === current) h.pop();
    const target = h.length ? h.pop()! : current ? folders.find((f) => f.id === current)?.parentId ?? null : undefined;
    setHistory(h);
    if (target === undefined) return;
    go(target);
    setQuery("");
  };
  const canGoBack = current !== null || history.some((id) => id !== current && (id === null || folders.some((f) => f.id === id)));

  const tree = useMemo(() => buildFolderTree(folders, sortDesigns(designs, prefs.sort), placements), [folders, designs, placements, prefs.sort]);
  const node = findFolderNode(tree, current) ?? tree;
  const searching = !!query.trim();

  /** Grid / list content: the folder's children, or every match below it while searching. */
  const items: ViewItems = useMemo(() => {
    if (!searching) return { folders: node.folders, designs: node.designs };
    const q = query.trim().toLowerCase();
    const hit = (s: string) => s.toLowerCase().includes(q);
    const where = (folderId: string | null) => (folderId ? folderPath(folders, folderId) : rootLabel);
    const fs = allFolderNodes(node).filter((n) => hit(n.folder.name) || hit(n.folder.description));
    const ds = sortDesigns(allDesigns(node).filter((d) => hit(d.name) || hit(d.shortDescription)), prefs.sort);
    return {
      folders: fs,
      designs: ds,
      locations: new Map([...fs.map((n) => [n.folder.id, where(n.folder.parentId)] as const), ...ds.map((d) => [d.id, where(folderOf(d.id))] as const)]),
    };
  }, [searching, query, node, folders, placements, prefs.sort]);
  const treeItems = useMemo(() => filterFolderTree({ folders: node.folders, designs: node.designs }, query), [node, query]);

  /** Display order of a folder's contents, used by every view: folders first, or mixed in the sort order. */
  const arrange = useCallback(
    (fs: FolderNode[], ds: DesignSummary[]): TreeEntry[] => orderEntries(fs, ds, prefs.sort, prefs.foldersFirst),
    [prefs.sort, prefs.foldersFirst],
  );

  /** Visible item order of the main view and of the explorer, for Shift+click ranges and Select all. */
  const orders = useMemo(() => {
    const flat = (fs: FolderNode[], ds: DesignSummary[], open: (id: string) => boolean): ItemKey[] =>
      arrange(fs, ds).flatMap((e) => e.kind === "design"
        ? [`design:${e.design.id}`]
        : [`folder:${e.node.folder.id}`, ...(open(e.node.folder.id) ? flat(e.node.folders, e.node.designs, open) : [])]);
    const main = prefs.layout === "tree"
      ? flat(treeItems.folders, treeItems.designs, (id) => searching || !collapsed.has(id))
      : flat(items.folders, items.designs, () => false);
    return { main, side: flat(tree.folders, tree.designs, (id) => !collapsed.has(id)) };
  }, [arrange, prefs.layout, treeItems, items, tree, collapsed, searching]);

  // Forget selected items that no longer exist (deleted elsewhere, or by a bulk action).
  useEffect(() => {
    const exists = (k: ItemKey) => {
      const i = itemOf(k);
      return i.kind === "design" ? designs.some((d) => d.id === i.id) : folders.some((f) => f.id === i.id);
    };
    setSelected((cur) => ([...cur].every(exists) ? cur : new Set([...cur].filter(exists))));
  }, [designs, folders]);

  const clearSelection = () => { if (selected.size) setSelected(new Set()); };
  const selectedItems = [...selected].map(itemOf);
  const selectedDesigns = selectedItems.filter((i) => i.kind === "design").map((i) => designs.find((d) => d.id === i.id)).filter((d): d is DesignSummary => !!d);
  const selectedFolders = selectedItems.filter((i) => i.kind === "folder").map((i) => folders.find((f) => f.id === i.id)).filter((f): f is Folder => !!f);

  /** Diagram settings are software-wide and apply to every diagram. Saves are debounced (sliders fire per step). */
  const changeView = (patch: Partial<ViewOptions>) => {
    const next = normalizeViewOptions(patch, viewOptions);
    setViewOptions(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveViewOptions(next), 250);
  };

  const refresh = async () => {
    const t = await (await ok(await fetch(`/api/files/${ownerId}`))).json() as FilesData;
    setDesigns(t.designs);
    setFolders(t.folders);
    setPlacements(t.placements);
    setAccess(t.access);
    setSharing(t.sharing);
    return t.folders;
  };

  /** Runs a request with the busy flag; reports failures instead of failing silently. */
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { alert(`Could not ${what}.\n\n${e instanceof Error ? e.message : String(e)}`); } finally { setBusy(false); }
  };

  const openNew = (folderId: string | null) => { setForm(EMPTY); setDialog({ kind: "new", folderId }); };
  const openEdit = (d: DesignSummary) => {
    setForm({ name: d.name, shortDescription: d.shortDescription, longDescription: d.longDescription });
    setDialog({ kind: "edit", design: d });
  };
  const openNewFolder = (parentId: string | null) => { setFolderName(""); setFolderDescription(""); setDialog({ kind: "newFolder", parentId }); };
  const openRenameFolder = (folder: Folder) => { setFolderName(folder.name); setFolderDescription(folder.description); setDialog({ kind: "renameFolder", folder }); };

  const save = () => run("save the design", async () => {
    if (dialog?.kind === "new") {
      const d = await (await ok(await fetch("/api/designs", json("POST", { ...form, folderId: dialog.folderId, ownerId })))).json();
      router.push(designHref(d, dialog.folderId ? { ...placements, [d.id]: dialog.folderId } : placements));
    } else if (dialog?.kind === "edit") {
      await ok(await fetch(`/api/designs/${dialog.design.id}`, json("PUT", form)));
      setDialog(null);
      await refresh();
    }
  });

  const saveFolder = () => run("save the folder", async () => {
    if (dialog?.kind === "newFolder") {
      await ok(await fetch("/api/folders", json("POST", { name: folderName, description: folderDescription, parentId: dialog.parentId, ownerId })));
      reveal(dialog.parentId);
    } else if (dialog?.kind === "renameFolder") {
      await ok(await fetch(`/api/folders/${dialog.folder.id}`, json("PATCH", { name: folderName, description: folderDescription })));
    }
    setDialog(null);
    await refresh();
  });

  /**
   * Moves designs / folders into `folderId` (null = top level). Items already there, and folders that would land inside
   * themselves, are skipped. Designs move by changing only the folder tree.
   */
  const moveItems = (list: TreeItem[], folderId: string | null) => canManage && run(list.length > 1 ? "move the items" : "move it", async () => {
    let moved = 0;
    for (const item of list) {
      if (item.kind === "design") {
        if (folderOf(item.id) === folderId) continue;
        await ok(await fetch(`/api/folders/placements/${encodeURIComponent(item.id)}`, json("PUT", { folderId })));
      } else {
        const f = folders.find((x) => x.id === item.id);
        if (!f || f.parentId === folderId) continue;
        if (folderId && isWithin(folders, folderId, item.id)) continue; // onto itself or inside itself
        await ok(await fetch(`/api/folders/${item.id}`, json("PATCH", { parentId: folderId })));
      }
      moved++;
    }
    setDialog(null);
    if (!moved) return;
    if (list.length > 1) setSelected(new Set());
    reveal(folderId, await refresh());
  });

  const duplicate = (d: DesignSummary) => run("duplicate the design", async () => {
    const copy = await (await ok(await fetch(`/api/designs/${d.id}/duplicate`, { method: "POST" }))).json() as DesignSummary;
    // Someone else's design: the copy is yours, at the top of your own files.
    if (!canManage && user) { router.push(designHrefOf(user.id, [], {}, copy)); return; }
    await refresh();
  });

  const copyLink = (href: string) => {
    const url = `${window.location.origin}${href}`;
    navigator.clipboard?.writeText(url).catch(() => prompt("Copy this link:", url));
  };
  const share = (nodeType: NodeType, id: string, name: string, href: string) => setDialog({ kind: "share", nodeType, id, name, href });

  const remove = async (d: DesignSummary) => {
    if (!confirm(`Delete “${d.name}”? This cannot be undone.`)) return;
    await run("delete the design", async () => { await ok(await fetch(`/api/designs/${d.id}`, { method: "DELETE" })); await refresh(); });
  };

  const removeFolder = async (n: FolderNode) => {
    const count = countDesigns(n);
    const where = n.folder.parentId ? `“${folderPath(folders, n.folder.parentId)}”` : "the top level";
    const msg = count || n.folders.length
      ? `Delete folder “${n.folder.name}”?\n\nIts ${count} design${count === 1 ? "" : "s"} and sub-folders are NOT deleted — they move up to ${where}.`
      : `Delete empty folder “${n.folder.name}”?`;
    if (!confirm(msg)) return;
    await run("delete the folder", async () => {
      await ok(await fetch(`/api/folders/${n.folder.id}`, { method: "DELETE" }));
      if (current === n.folder.id) go(n.folder.parentId, true);
      await refresh();
    });
  };

  /** Deletes the selected designs (permanently) and folders (their other contents move up a level). */
  const removeSelection = async () => {
    const nd = selectedDesigns.length, nf = selectedFolders.length;
    if (!nd && !nf) return;
    const parts = [nd ? `${nd} design${nd === 1 ? "" : "s"}` : "", nf ? `${nf} folder${nf === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
    const msg = `Delete ${parts}?` +
      (nd ? `\n\nSelected designs are deleted permanently with their version history. This cannot be undone.` : "") +
      (nf ? `\n\nFor folders, only the folder is removed: designs and sub-folders inside it that are not selected move up a level.` : "");
    if (!confirm(msg)) return;
    await run("delete the selected items", async () => {
      for (const d of selectedDesigns) await ok(await fetch(`/api/designs/${d.id}`, { method: "DELETE" }));
      for (const f of selectedFolders) {
        const res = await fetch(`/api/folders/${f.id}`, { method: "DELETE" });
        if (res.status !== 404) await ok(res); // 404: already gone
      }
      if (current && selectedFolders.some((f) => f.id === current)) go(null, true);
      setSelected(new Set());
      await refresh();
    });
  };

  const selectionLabel = () => {
    const nd = selectedDesigns.length, nf = selectedFolders.length;
    return [nd ? `${nd} design${nd === 1 ? "" : "s"}` : "", nf ? `${nf} folder${nf === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
  };
  /** Menu for an item that is part of a multi-selection: acts on the whole selection. */
  const selectionMenu = (): MenuEntry[] => canManage ? [
    { label: `Move ${selected.size} items to…`, onClick: () => setDialog({ kind: "moveSelection" }) },
    { label: "Clear selection", onClick: () => setSelected(new Set()) },
    { type: "separator" },
    { label: `Delete ${selected.size} items…`, onClick: () => void removeSelection() },
  ] : [{ label: "Clear selection", onClick: () => setSelected(new Set()) }];
  const inSelection = (item: TreeItem) => selected.size > 1 && selected.has(keyOf(item));

  const actions: HomeActions = {
    openFolder,
    openDesign: (id) => { const d = designs.find((x) => x.id === id); if (d) router.push(designHref(d)); },
    designHref: (d) => designHref(d),
    sharing: (type, id) => sharing[nodeKey(type, id)] ?? null,
    toggle,
    newDesign: openNew,
    newFolder: openNewFolder,
    showMenu: (at, entries) => setMenu({ ...at, entries }),
    arrange,
    folderMenu: (n) => inSelection({ kind: "folder", id: n.folder.id }) ? selectionMenu() : [
      { label: "Open", onClick: () => openFolder(n.folder.id) },
      { label: "Copy link", onClick: () => copyLink(hrefOf(n.folder.id)) },
      ...(canManage ? [
        { type: "separator" as const },
        { label: "Share…", onClick: () => share("folder", n.folder.id, n.folder.name, hrefOf(n.folder.id)) },
        { type: "separator" as const },
        { label: "New design here…", onClick: () => openNew(n.folder.id) },
        { label: "New folder here…", onClick: () => openNewFolder(n.folder.id) },
      ] : []),
      ...(allows(accessOf("folder", n.folder.id), "edit") ? [
        { type: "separator" as const },
        { label: "Edit name & description…", onClick: () => openRenameFolder(n.folder) },
      ] : []),
      ...(canManage ? [
        { label: "Move to…", onClick: () => setDialog({ kind: "moveFolder", folder: n.folder }) },
        { type: "separator" as const },
        { label: "Delete folder…", onClick: () => removeFolder(n) },
      ] : []),
    ],
    designMenu: (d) => inSelection({ kind: "design", id: d.id }) ? selectionMenu() : [
      { label: "Open", onClick: () => router.push(designHref(d)) },
      { label: "Copy link", onClick: () => copyLink(designHref(d)) },
      ...(canManage ? [{ label: "Share…", onClick: () => share("design", d.id, d.name, designHref(d)) }] : []),
      { type: "separator" as const },
      ...(allows(accessOf("design", d.id), "edit") ? [{ label: "Edit info…", onClick: () => openEdit(d) }] : []),
      ...(user ? [{ label: canManage ? "Duplicate" : "Make a copy in my files", onClick: () => duplicate(d) }] : []),
      ...(canManage ? [
        { label: "Move to…", onClick: () => setDialog({ kind: "moveDesign", design: d }) },
        { type: "separator" as const },
        { label: "Delete design…", onClick: () => remove(d) },
      ] : []),
    ],
  };

  /** Right-click on empty space in the documents region: create in the current folder, change layout / sort. */
  const backgroundMenu = (): MenuEntry[] => [
    ...(canManage ? [
      { label: "New design…", onClick: () => openNew(current) },
      { label: "New folder…", onClick: () => openNewFolder(current) },
      { label: "Import SQL / JSON…", onClick: () => setDialog({ kind: "import", folderId: current }) },
      { type: "separator" as const },
    ] : []),
    { label: selectMode ? "Stop selecting" : "Select items", onClick: () => toggleSelectMode() },
    ...(orders.main.length ? [{ label: "Select all", onClick: () => selectAll() }] : []),
    { type: "separator" },
    { type: "submenu", label: "View", items: LAYOUTS.map((l) => ({ label: l.label, checked: prefs.layout === l.id, onClick: () => updatePrefs({ layout: l.id }) })) },
    { type: "submenu", label: "Sort by", items: [
      ...SORTS.map((o): MenuEntry => ({ label: o.label, checked: prefs.sort === o.id, onClick: () => updatePrefs({ sort: o.id }) })),
      { type: "separator" },
      { label: "Folders first", checked: prefs.foldersFirst, onClick: () => updatePrefs({ foldersFirst: !prefs.foldersFirst }) },
    ] },
    ...(current && allows(accessOf("folder", current), "edit") ? [
      { type: "separator" as const },
      { label: "Edit this folder…", onClick: () => { const f = folders.find((x) => x.id === current); if (f) openRenameFolder(f); } },
    ] : []),
    ...(current && canManage ? [
      { label: "Share this folder…", onClick: () => { const f = folders.find((x) => x.id === current); if (f) share("folder", f.id, f.name, hrefOf(f.id)); } },
    ] : []),
  ];

  const toggleSelectMode = () => {
    if (selectMode) setSelected(new Set());
    setSelectMode(!selectMode);
  };
  const selectAll = () => setSelected(new Set(orders.main));

  // Keyboard: Esc clears the selection, Ctrl/⌘+A selects everything shown, Delete / ⌘⌫ deletes the selection.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  const backHandler = useRef<() => void>(() => {});
  backHandler.current = () => { if (canGoBack && !dialog) goBack(); };
  keyHandler.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (dialog || menu || t?.closest("input, textarea, select, [contenteditable=true]")) return;
    const mod = e.metaKey || e.ctrlKey;
    // Back: Alt+← (Windows/Linux) or ⌘[ / ⌘← (Mac).
    if ((e.altKey && e.key === "ArrowLeft") || (e.metaKey && (e.key === "[" || e.key === "ArrowLeft"))) {
      if (canGoBack) { e.preventDefault(); goBack(); }
      return;
    }
    if (e.key === "Escape" && (selected.size || selectMode)) { e.preventDefault(); setSelected(new Set()); setSelectMode(false); }
    else if (mod && e.key.toLowerCase() === "a" && orders.main.length) { e.preventDefault(); selectAll(); }
    else if (canManage && selected.size && (e.key === "Delete" || (e.key === "Backspace" && mod))) { e.preventDefault(); void removeSelection(); }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyHandler.current(e);
    // The mouse's back button (button 3) also goes back a folder.
    const onMouse = (e: MouseEvent) => { if (e.button === 3) { e.preventDefault(); backHandler.current(); } };
    window.addEventListener("keydown", on);
    window.addEventListener("mouseup", onMouse);
    return () => { window.removeEventListener("keydown", on); window.removeEventListener("mouseup", onMouse); };
  }, []);

  // Sidebar resize (drag the splitter).
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = prefs.sidebarWidth;
    const move = (ev: PointerEvent) => setPrefs((p) => ({ ...p, sidebarWidth: Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w0 + ev.clientX - x0)) }));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPrefs((p) => { saveHomePrefs(p); return p; });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const isEmpty = designs.length === 0 && folders.length === 0;
  const path = folderAncestors(folders, current);
  const currentFolder = path.length ? path[path.length - 1] : null;
  const title = currentFolder ? currentFolder.name : rootLabel;
  const shown = prefs.layout === "tree" ? treeItems : items;
  const nothingHere = shown.folders.length === 0 && shown.designs.length === 0;

  return (
    <DropProvider onDrop={moveItems}>
    <SelectionProvider selected={selected} selectMode={selectMode} orders={orders} setSelected={setSelected}>
    <div className="flex h-screen flex-col">
      <HomeMenuBar
        user={user}
        canCreate={canManage}
        viewOptions={viewOptions}
        onChange={changeView}
        onNew={() => openNew(current)}
        onNewFolder={() => openNewFolder(current)}
        onImport={() => setDialog({ kind: "import", folderId: current })}
        onSettings={() => setDialog({ kind: "settings" })}
        layout={prefs.layout}
        onLayout={(layout) => updatePrefs({ layout })}
        sidebar={prefs.sidebar}
        onSidebar={(sidebar) => updatePrefs({ sidebar })}
      />
      <div className="flex min-h-0 flex-1">
        {prefs.sidebar && (
          <>
            <aside className="hidden shrink-0 border-r border-slate-200 md:block" style={{ width: prefs.sidebarWidth }}>
              <FolderSidebar
                tree={tree}
                rootLabel={rootLabel}
                canCreate={canManage}
                current={current}
                collapsed={collapsed}
                actions={actions}
                onCollapseAll={() => updatePrefs({ collapsed: folders.map((f) => f.id) })}
              />
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize explorer"
              onPointerDown={startResize}
              onDoubleClick={() => updatePrefs({ sidebarWidth: DEFAULT_HOME_PREFS.sidebarWidth })}
              className="-ml-1 hidden w-1 shrink-0 cursor-col-resize hover:bg-blue-400/60 active:bg-blue-500 md:block"
              title="Drag to resize · double-click to reset"
            />
          </>
        )}

        <MainArea>
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
            <div className="mb-1 flex min-h-7 min-w-0 items-center gap-2">
              {canGoBack && (
                <button
                  type="button"
                  onClick={goBack}
                  title="Back (Alt+← · ⌘[)"
                  aria-label="Back"
                  className="flex items-center gap-1 rounded-md border border-slate-300 bg-white py-0.5 pl-1.5 pr-2.5 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <UiIcon name="back" className="h-4 w-4" />
                  Back
                </button>
              )}
              {path.length > 0 && <Breadcrumbs path={path} onOpen={openFolder} rootLabel={rootLabel} />}
            </div>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <div className="min-w-0">
                <h1 className="flex min-w-0 items-center gap-2 text-2xl font-bold">
                  {current && <FolderIcon className="h-6 w-6" />}
                  <span className="truncate">{title}</span>
                </h1>
                {currentFolder?.description && (
                  <p className="mt-0.5 line-clamp-2 max-w-2xl whitespace-pre-line text-sm text-slate-500" title={currentFolder.description}>{currentFolder.description}</p>
                )}
              </div>
              <div className="ml-auto flex flex-wrap gap-2">
                {canManage && current && (
                  <Button onClick={() => { const f = currentFolder; if (f) share("folder", f.id, f.name, hrefOf(f.id)); }} title="Who can open this folder">Share</Button>
                )}
                {canManage ? (
                  <>
                    <Button onClick={() => openNewFolder(current)}>+ New folder</Button>
                    <Button onClick={() => setDialog({ kind: "import", folderId: current })}>Import SQL / JSON</Button>
                    <Button variant="primary" onClick={() => openNew(current)}>+ New design</Button>
                  </>
                ) : (
                  <span className="self-center rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600" title="Shared with you by the owner">
                    {current && accessOf("folder", current) === "edit" ? "You can edit" : "View only"} · {files.owner.name}
                  </span>
                )}
              </div>
            </div>

            {!isEmpty && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <TextInput
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={current ? `Search in “${title}”…` : "Search designs and folders…"}
                  className="max-w-xs"
                  aria-label="Search designs and folders"
                />
                <label className="flex items-center gap-1.5 text-xs text-slate-500">
                  Sort
                  <SelectInput value={prefs.sort} onChange={(e) => updatePrefs({ sort: e.target.value as DesignSort })} className="w-auto">
                    {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </SelectInput>
                </label>
                <label
                  className="flex cursor-pointer select-none items-center gap-1.5 text-xs text-slate-600"
                  title="On: folders are listed before designs. Off: folders and designs are sorted together."
                >
                  <input
                    type="checkbox"
                    checked={prefs.foldersFirst}
                    onChange={(e) => updatePrefs({ foldersFirst: e.target.checked })}
                    className="h-3.5 w-3.5 accent-blue-600"
                  />
                  Folders first
                </label>
                {prefs.layout === "tree" && folders.length > 0 && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => updatePrefs({ collapsed: [] })}>Expand all</Button>
                    <Button size="sm" variant="ghost" onClick={() => updatePrefs({ collapsed: folders.map((f) => f.id) })}>Collapse all</Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant={selectMode ? "primary" : "secondary"}
                  className="ml-auto"
                  aria-pressed={selectMode}
                  onClick={toggleSelectMode}
                  title="Select several designs and folders (or Ctrl/⌘+click, Shift+click for a range)"
                >
                  <span aria-hidden>☑</span> {selectMode ? "Done selecting" : "Select"}
                </Button>
                <LayoutSwitch value={prefs.layout} onChange={(layout) => updatePrefs({ layout })} />
              </div>
            )}

            {selected.size > 0 && (
              <div role="toolbar" aria-label="Selection" className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm shadow-sm">
                <span className="font-semibold text-blue-900">{selected.size} selected</span>
                <span className="text-blue-800/70">({selectionLabel()})</span>
                <div className="ml-auto flex flex-wrap gap-2">
                  {canManage && <Button size="sm" onClick={() => setDialog({ kind: "moveSelection" })}>Move to…</Button>}
                  {canManage && <Button size="sm" variant="danger" onClick={() => void removeSelection()}>Delete…</Button>}
                  <Button size="sm" variant="ghost" onClick={selectAll} disabled={orders.main.every((k) => selected.has(k))}>Select all</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
                </div>
              </div>
            )}

            <DocumentsRegion folderId={current} flush={!nothingHere && !isEmpty && prefs.layout !== "grid"} onContextMenu={contextMenu(actions, backgroundMenu)} onEmptyClick={clearSelection}>
              {isEmpty ? (
                canManage
                  ? <EmptyHint>No designs yet. Create one or import existing SQL to get started — or right-click here.</EmptyHint>
                  : <EmptyHint>Nothing here is shared with you.</EmptyHint>
              ) : nothingHere ? (
                searching ? <EmptyHint>Nothing matches “{query}”.</EmptyHint> : !canManage ? <EmptyHint>This folder is empty.</EmptyHint> : (
                  <EmptyHint>
                    This folder is empty. Drag designs or folders here, right-click to create one, or{" "}
                    <button type="button" className="text-blue-600 underline" onClick={() => openNew(current)}>create a design</button>.
                  </EmptyHint>
                )
              ) : prefs.layout === "grid" ? (
                <GridView items={items} actions={actions} foldersFirst={prefs.foldersFirst} />
              ) : prefs.layout === "list" ? (
                <ListView items={items} sort={prefs.sort} onSort={(sort) => updatePrefs({ sort })} actions={actions} />
              ) : (
                <TreeView folders={treeItems.folders} designs={treeItems.designs} collapsed={collapsed} forceExpanded={searching} actions={actions} />
              )}
            </DocumentsRegion>
            <p className="mt-2 hidden shrink-0 text-xs text-slate-400 sm:block">
              Tip: click an item to open it. Ctrl/⌘+click selects instead (Shift+click for a range, or use <b className="font-medium">Select</b>); drag a selection onto a folder to move it all. Right-click empty space to create a folder or design here.
            </p>
          </div>
        </MainArea>
      </div>
    </div>

    {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={() => setMenu(null)} />}

    {(dialog?.kind === "new" || dialog?.kind === "edit") && (
      <Modal
        title={dialog.kind === "new" ? "New design" : "Edit design info"}
        onClose={() => setDialog(null)}
        footer={<><Button onClick={() => setDialog(null)}>Cancel</Button><Button variant="primary" disabled={busy || !form.name.trim()} onClick={save}>{dialog.kind === "new" ? "Create & open" : "Save"}</Button></>}
      >
        {dialog.kind === "new" && dialog.folderId && <p className="mb-3 text-sm text-slate-600">In folder <b>{folderPath(folders, dialog.folderId)}</b></p>}
        <DesignMetaForm value={form} onChange={setForm} />
      </Modal>
    )}

    {(dialog?.kind === "newFolder" || dialog?.kind === "renameFolder") && (
      <Modal
        title={dialog.kind === "newFolder" ? "New folder" : "Edit folder"}
        onClose={() => setDialog(null)}
        footer={<><Button onClick={() => setDialog(null)}>Cancel</Button><Button variant="primary" disabled={busy || !folderName.trim()} onClick={saveFolder}>{dialog.kind === "newFolder" ? "Create" : "Save"}</Button></>}
      >
        <form onSubmit={(e) => { e.preventDefault(); if (folderName.trim() && !busy) void saveFolder(); }} className="space-y-3">
          <p className="text-sm text-slate-600">
            Folders only organise this list; they are not created on disk.
            {dialog.kind === "newFolder" && <> Inside: <b>{dialog.parentId ? folderPath(folders, dialog.parentId) : "Top level"}</b></>}
          </p>
          <Field label="Folder name">
            <TextInput value={folderName} autoFocus onChange={(e) => setFolderName(e.target.value)} placeholder="e.g. Banking" />
          </Field>
          <Field label="Description (optional)">
            <TextArea rows={3} value={folderDescription} onChange={(e) => setFolderDescription(e.target.value)} placeholder="What this folder holds" />
          </Field>
        </form>
      </Modal>
    )}

    {dialog?.kind === "moveDesign" && (
      <MoveToFolderModal
        title={`Move “${dialog.design.name}”`}
        folders={folders}
        current={folderOf(dialog.design.id)}
        onClose={() => setDialog(null)}
        onMove={(folderId) => moveItems([{ kind: "design", id: dialog.design.id }], folderId)}
      />
    )}

    {dialog?.kind === "moveFolder" && (
      <MoveToFolderModal
        title={`Move folder “${dialog.folder.name}”`}
        folders={folders}
        current={dialog.folder.parentId}
        movingFolderIds={[dialog.folder.id]}
        onClose={() => setDialog(null)}
        onMove={(folderId) => moveItems([{ kind: "folder", id: dialog.folder.id }], folderId)}
      />
    )}

    {dialog?.kind === "moveSelection" && (
      <MoveToFolderModal
        title={`Move ${selected.size} item${selected.size === 1 ? "" : "s"} (${selectionLabel()})`}
        folders={folders}
        current={(() => {
          const places = new Set([...selectedDesigns.map((d) => folderOf(d.id)), ...selectedFolders.map((f) => f.parentId)]);
          return places.size === 1 ? [...places][0] : undefined;
        })()}
        movingFolderIds={selectedFolders.map((f) => f.id)}
        onClose={() => setDialog(null)}
        onMove={(folderId) => moveItems(selectedItems, folderId)}
      />
    )}

    {dialog?.kind === "settings" && (
      <Modal title="Diagram settings" onClose={() => setDialog(null)} footer={<Button variant="primary" onClick={() => setDialog(null)}>Done</Button>}>
        <p className="mb-4 text-sm text-slate-600">
          Diagram settings are saved in the application and apply to <b>every diagram</b>. Changing them inside a diagram
          changes them here too.
        </p>
        <ViewOptionsFields value={viewOptions} onChange={changeView} showViewMode={false} />
      </Modal>
    )}

    {dialog?.kind === "share" && (
      <ShareModal
        nodeType={dialog.nodeType}
        id={dialog.id}
        name={dialog.name}
        href={dialog.href}
        onClose={() => setDialog(null)}
        onSaved={() => void refresh()}
      />
    )}

    {dialog?.kind === "import" && (
      <ImportModal
        onClose={() => setDialog(null)}
        onImport={async ({ meta, data }) => {
          const res = await ok(await fetch("/api/designs", json("POST", {
            name: meta.name || "Imported design", shortDescription: meta.shortDescription ?? "", longDescription: meta.longDescription ?? "",
            data, folderId: dialog.folderId, ownerId,
          })));
          const d = await res.json();
          router.push(designHref(d, dialog.folderId ? { ...placements, [d.id]: dialog.folderId } : placements));
        }}
      />
    )}
    </SelectionProvider>
    </DropProvider>
  );
}

/** The scrolling main area. */
function MainArea({ children }: { children: ReactNode }) {
  return <main className="scroll-thin flex min-w-0 flex-1 flex-col overflow-auto bg-white">{children}</main>;
}

/**
 * The white documents region holding the current folder's contents. It fills the remaining height; its empty space
 * takes drops (move into the current folder) and right-clicks (create here).
 */
function DocumentsRegion({
  folderId, flush, onContextMenu, onEmptyClick, children,
}: {
  folderId: string | null;
  /** List / tree: the content is the region itself — no padding, header flush with the edges. */
  flush?: boolean;
  onContextMenu: (e: React.MouseEvent) => void;
  onEmptyClick: () => void;
  children: ReactNode;
}) {
  const drop = useDropTarget(folderId, "bg");
  return (
    <section
      {...drop.props}
      onContextMenu={onContextMenu}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("[draggable=true], button, a")) onEmptyClick(); }}
      aria-label="Documents"
      className={`min-h-64 flex-1 rounded-lg border bg-white transition-colors ${flush ? "overflow-hidden" : "p-4"} ${
        drop.over ? "border-blue-400 bg-blue-50/40 ring-2 ring-blue-200" : "border-slate-200"
      }`}
    >
      {children}
    </section>
  );
}

function EmptyHint({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-56 items-center justify-center p-8 text-center text-sm text-slate-500">{children}</div>;
}

function LayoutSwitch({ value, onChange }: { value: HomeLayout; onChange: (l: HomeLayout) => void }) {
  return (
    <div role="radiogroup" aria-label="Layout" className="flex rounded-md border border-slate-300 bg-white p-0.5">
      {LAYOUTS.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={value === l.id}
          onClick={() => onChange(l.id)}
          title={`${l.label} view`}
          className={`flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium ${value === l.id ? "bg-slate-800 text-white dark:bg-slate-300" : "text-slate-600 hover:bg-slate-100"}`}
        >
          <UiIcon name={l.id} className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{l.label}</span>
        </button>
      ))}
    </div>
  );
}
