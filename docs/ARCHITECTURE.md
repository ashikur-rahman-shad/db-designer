# Architecture

Next.js (App Router, `src/app`), React 19, TypeScript, Tailwind CSS 4, Zustand + Immer, SQLite via `better-sqlite3`.

## Layers
```
src/
  app/                    Routes only (thin): pages + REST API
    page.tsx              /                 -> DesignListTemplate
    designs/[id]/page.tsx /designs/:id      -> EditorTemplate
    api/designs/...       GET/POST list+create, GET/PUT/DELETE by id
  components/             Atomic design
    atoms/                Button, IconButton, TextInput, TextArea, SelectInput, Chip, Checkbox, Label
    molecules/            Field, Modal, MenuDropdown, ColorPicker, ColumnEditor, ForeignKeyPicker, DesignCard, DesignMetaForm
    organisms/            Canvas (three layers: blank background, RegionLayer, tables; the MenuBar's Regions button picks which
                          one the pointer works on), RegionLayer + RegionPropertiesPanel (background regions), TableNode (position/drag/resize), TableCard (presentational table, also used by TableDetailPanel, where InlineRowEditor edits a double-clicked column / group row or the header in place, and RowGutters lets rows be dragged by pressing on them away from text (no buttons); drop positions come from domain/rowDrag), RelationshipLayer, SidePanel, TablePropertiesPanel,
                          RelationshipPanel, MenuBar, SettingsModal, ImportModal, ExportSqlModal, DesignInfoModal
    templates/            DesignListTemplate, EditorTemplate (page-level composition, autosave)
  domain/                 Pure TypeScript, no React/DOM: types, factories, grid (GRID/PLACE_GRID, snap/snapPos), region geometry, layout metrics, routing
  lib/                    sql/{tokenizer,import,export}, json, download, friendlyNames (the app-wide "friendly column names" reading preference)
  store/editorStore.ts    Zustand+Immer store: the editor's single source of truth
  server/                 db.ts (SQLite connection + schema), designRepository.ts
```
**Two grids** (`domain/grid.ts`): `PLACE_GRID` (40px, = 4 × `GRID`) is the placement grid — the squares drawn on the canvas and
what `snapPos()` snaps positions to (table x/y, a fixed table width, region corners, and a relationship's middle run with the
dot that adjusts it: `routeRelationship` puts `xm` and `route.handle` on a grid line with `onGrid()`, which keeps the dot on the
run when the run is too short to hold one). `GRID` (10px) is the layout quantum that
`snap()` defaults to: row heights, automatic widths, line clearances and the `bend` of a relationship are counted in it, and it
is baked into saved designs, which is why the two are separate — the drawn grid can be made coarser without reshaping a single
table or moving a bent line.

Dependency direction: `app → components → store → domain`; `lib → domain`; `server → domain`. Atoms never import the store;
molecules are prop-driven; organisms/templates may use the store.

## Data model (`src/domain/types.ts`)
`Design { id, name, shortDescription, longDescription, data }` where `data: DesignData`:
- `tables[]` – `{ id, name, description, color, x, y, width, items[] }`; `items` is the ordered list of **columns and groups**
  (`kind: "column" | "group"`; a group holds its own `items[]`, so groups can contain groups — older data with a group's
  `columns[]` is read into `items` by `normalizeDesignData`). Tree helpers live in `domain/model.ts` (`allColumns`, `allGroups`,
  `findGroup`, `locateItem`, `groupPath`, `detachItem`, `groupChoices`). This nesting makes custom order and optional grouping trivial.
- `regions[]` – `{ id, label, description, points[], color, fillOpacity, strokeOpacity, strokeWidth }`: the **background-region
  layer**, irregular polygons drawn behind the tables to mark areas of the diagram. `points` are the corners in drawing order
  (world coordinates, grid-snapped); the polygon closes itself, so the first corner is never repeated — `domain/region.ts` holds
  all of the geometry (bbox, area, centroid, point-in-polygon, edge midpoints / nearest edge for adding corners, `cleanPoints`, and the label's
  placement along the outline: `perimeter`, `boundaryPoint` with an outward normal, `regionLabelPlacementAt` (the pointer inside the region gives a free
  offset from its middle, outside it the nearest spot on the outline), and `placeRegionLabel`. Both sides need the
  same clearance — the label box's extent along the edge's normal (`boxReach`) plus the gap, not half its height, or a wide
  label straddles a slanted border — but reach it differently: an outside label is placed at it and nudged past a nearby corner
  with `boxCrossesOutline`, while an inside one is dropped freely and then pushed back off each edge it has come too close to
  (`holdInside`, a few passes so corners settle), falling back to the region's middle when it cannot fit at all. `regionLabelLayout` wraps all of
  it into the one layout (lines, box, point, side) that the canvas, the SVG export and the properties panel all read, so they
  cannot drift apart; the gap between block and outline is the `regionLabelGap` setting)
  and is used by the canvas layer, the properties panel and the SVG export alike. `color` is the single colour of the shape:
  `regionPaint(region, { mode, paper })` turns it into the body and border paint: `"solid"` (the default — the colour mixed
  into `paper`, a hex paper giving a hex result for an SVG file and `var(--paper)` a theme-following `color-mix()`) is the
  finished look used by the panel preview, the export and the tables layer with the grid off, so canvas and file match
  exactly; `"working"` is an `rgba()` paint, really see-through. `canvasPaintMode({ layerActive, showGrid })` picks between
  them for the canvas: see-through while the region layer is active (it covers the tables) or while the grid is shown (the
  grid is drawn under the regions and has to carry on through them). Translucency always lives in the colour, never in an
  `opacity` / `fill-opacity` attribute. A region is decoration, not a grouping: the tables inside it are
  not members of it (that is `tableGroups`). Paint order = array order.
- `tableGroups[]` – `{ id, name, description }`: named sets of tables; a table points to one via `groupId` (null = ungrouped). Separate from the
  *column* groups that live inside `table.items`. Deleting a group clears `groupId` on its tables; on import dangling ids are dropped.
- `relationships[]` – a foreign key `from` (child column) → `to` (parent column), with `onDelete`, `onUpdate`, `label`, `bend`.
  The "FK" flag of a column is *derived* from the existence of a relationship, so it can never be inconsistent.
- No `settings`: diagram settings (`DesignSettings`) are application-wide, held in the store as `settings` (beside `data`)
  and passed explicitly to layout / routing / exports (`tableLayout(…, settings)`, `tableBoxes(…, settings)`,
  `routeRelationship(…, settings)`, `buildSvg`, `buildDrawioXml`, `exportJson`; defaults when omitted).

SQLite tables:
- `app_settings(key, value JSON, updated_at)` – software-wide preferences; currently the **diagram settings** (`viewOptions`:
  every `DesignSettings` field — view toggles *and* rendering settings, including `dimOnSelect` / `dimStrength` (the selection
  spotlight, capped at `MAX_DIM_STRENGTH` = 0.5) — plus panels and undo limit; `domain/viewOptions.ts`). The dimming colour comes
  from the theme (`--dim-rgb`) and only its alpha is the setting, so it stays right in both themes. Defaults live in
  `DEFAULT_SETTINGS` and apply to a fresh installation only — stored options are merged over them, so changing a default (the grid
  now starts off) never overrides what a user has already chosen. **Exception: the view mode.** Every diagram opens in the **logical** view (`load()` sets
  `viewMode = "logical"` whatever is stored, and `DEFAULT_SETTINGS.viewMode` is `"logical"` for anything without settings,
  e.g. visitors on a shared link). The full (physical) view is only a switch inside an open diagram; the home page offers no
  view-mode setting. `server/settingsRepository.ts`, `GET/PUT /api/settings/view`.
  The editor page passes them to `EditorTemplate`, whose `load()` puts them in the store's `settings` (defaults if none are stored yet);
  a store subscription saves changes (debounced). Group collapse is session state: `load()` collapses every column group and
  `transient()` store updates (diagram settings, collapse) never bump `rev`; `comparableContent()` ignores the `settings` block that rows from older versions may still contain (`normalizeDesignData` drops it on read).
- `designs(id, name, short_description, long_description, data JSON, created_at, updated_at)` – the **latest edit state**; autosave overwrites it.
  Design content only: it knows nothing about folders.
- **Folder tree** (home page), kept apart from the designs and referring to them by id (`server/folderRepository.ts`, never touches `designs`):
  - `folders(id, name, parent_id → folders ON DELETE SET NULL, created_at, updated_at, description)` – virtual folders (parent NULL = top
    level). `description` was added later (`migrate()` adds the column, default '').
  - `folder_items(design_id PK → designs ON DELETE CASCADE, folder_id → folders ON DELETE CASCADE, updated_at)` – places a design in a
    folder; no row = top level. Moving a design between folders only upserts / deletes its `folder_items` row.
  - Folder moves refuse cycles; deleting a folder re-parents its sub-folders and items to its parent in one transaction.
  - Migration (`db.ts` `migrate()`): databases from the short-lived layout with `designs.folder_id` get a `VACUUM INTO` backup
    (`designs.db.before-folder-items-<time>.bak`), placements copied to `folder_items`, and `designs` rebuilt without the column
    (foreign keys off during the swap so `design_versions` is not cascaded; row count and `foreign_key_check` verified).
  - API: `GET /api/folders` → `{ folders, placements: { designId: folderId } }`, `POST /api/folders` (`{ name, parentId }`),
    `PATCH /api/folders/:id` (`{ name?, description?, parentId? }`), `DELETE /api/folders/:id`, `PUT /api/folders/placements/:designId` (`{ folderId }`).
    `POST /api/designs` accepts `folderId` (placed after creation); duplicating places the copy next to the original.
  - Tree building, filtering, sorting and cycle checks are pure helpers in `domain/folderTree.ts`. The home UI is `templates/DesignListTemplate.tsx`
    with `organisms/home/` (FolderSidebar, Breadcrumbs, Grid/List/TreeView, MoveToFolderModal; `homeDnd.tsx` = one shared drag-and-drop
    context so only the innermost hovered target highlights; `homeActions.ts` = the actions/menus every view uses, shown via `ContextMenu`;
    `homeSelection.tsx` = multi-selection context + `useSelectable(item, scope, onOpen)`, which handles clicks in the capture
    phase — a plain click opens the item (`onOpen`; the item's own `<Link>` is suppressed so every part of a card / row opens the
    same way), while Ctrl/⌘+click, Shift+click and checkbox mode select — and drags the whole selection; drag payloads are arrays
    of `{ kind, id }`).
- `design_versions(id, design_id → designs ON DELETE CASCADE, version, note, name, short_description, long_description, data JSON, created_at, UNIQUE(design_id, version))`
  – immutable snapshots. `version = MAX(version) + 1` per design, computed inside a transaction (`server/versionRepository.ts`).
  "Modified since version" is computed by comparing the current state with the latest snapshot's content (not by timestamps).
API: `POST /api/designs/:id/duplicate` (copy of the latest state, no versions), `GET/POST /api/designs/:id/versions`, `GET /api/designs/:id/versions/:n`, `POST /api/designs/:id/versions/:n/restore`.
**Right-click.** `atoms/NoNativeContextMenu` (mounted once in `app/layout.tsx`) turns the browser menu off everywhere but in
text fields. The canvas menu is store state (`canvasMenu`: a screen point + a `CanvasMenuTarget` — table / column / group /
region / empty canvas), opened by `TableNode`, `RegionLayer` and `Canvas` and drawn by `organisms/CanvasContextMenu` inside
`molecules/PointerPopover` (a panel at a point: kept in the window, closed by Escape, a scroll, a resize or a press outside —
`pointerdown`, so that press still does its own job). It is cleared by anything that changes what is on the canvas (`load`,
`setMode`, `setActiveLayer`, `openDetail`). The menu only calls ordinary store actions, so every edit it makes is undoable and
saved like any other. Duplication lives in `domain/copy.ts` (`copyName`, `copyItems` with its old→new id map, `asPlainCopy`)
with `duplicateTable` / `duplicateColumn` / `duplicateGroup` in the store. In the table view `TableCard` has no menu: `onEdit`
is wired to right-click as well as double-click, so a right-click edits the row in place.

**Canvas layers.** The canvas is three layers: the blank background, the region layer, and the tables with their relationship
lines. The store's `activeLayer` (`"tables" | "regions"`, view state, never saved) says which one the pointer works on; switching
it clears the selection. While `"regions"` is active, `Canvas` raises `RegionLayer` above the tables (`z-30`) and wraps the whole
table group in a `pointer-events: none` div, so drawing over a table can never grab the table; otherwise `RegionLayer` is rendered
first (no z-index, so DOM order puts it under the lines and tables) and is deaf to the pointer. The layer has **no tool state**: the
half-drawn outline lives in `RegionLayer`'s local state and *is* the draw mode, so an unfinished shape is never part of the
design and nothing has to be switched off. A full-world transparent rect sits under the regions and collects presses: on empty
canvas a press that moves starts an outline (first corner on the nearest grid crossing), and while an outline is in progress the
regions go deaf so every press adds a corner (Enter / a double-click / clicking the first corner closes it, Esc throws it away).
`setActiveLayer("regions")` is refused while `isReadOnly`, and `setMode`, `setSimulation` and `load` put the pointer back on the
tables layer, so the Edit-only button can always be reached. Handle sizes are divided by the zoom to keep a constant screen size.

Modes (top bar): **Edit**, **View** and **Simulate**. The store's `mode` is `"edit" | "view"` (view state, never saved);
Simulate is `simulation.status`. `isReadOnly(s)` (= an old version is open, View mode, or the simulation is on) makes `mutate()`
and undo / redo refuse every edit, and components read it with `useReadOnly()` to offer none: no table drag / resize, no line
bend or label drag, no inline editing or row dragging in the table view, disabled Properties / dummy-data fieldsets and add
buttons. Selecting, searching, opening tables, folding groups and the view settings still work.

Viewing an old version: the page reads `?version=N` and passes that snapshot to `EditorTemplate` with `viewing`; the store then sets
`viewing`, `mutate()` ignores everything except view-only actions (and never bumps `rev`), and `saveNow()` returns false while
`viewing` is set, so autosave can never overwrite the latest state. `EditorTemplate` loads the store in a layout effect and renders
children only afterwards (no store writes during render).
Client: `lib/designApi.ts` (`saveNow`, `saveVersion`, `restoreVersion`), `SaveVersionModal`, `VersionHistoryModal`.
The whole diagram is stored as one JSON document (`data`); the list page reads only counts from it.

## Accounts, ownership and sharing
- **Users** (`users`: int id, name, email (unique, case-insensitive), scrypt `password_hash` — `server/passwords.ts`) sign up on
  `/signup` without email verification. The **super admin** is user id **0** and is not a row: its login is `ADMIN_EMAIL` /
  `ADMIN_PASSWORD` (`ADMIN_NAME`) from the env (`.env.example`); its password is changed there, not in the app. It can do
  anything with every item and manages users (create, set password, delete — their files pass to it) and **user groups**
  (`user_groups`, `user_group_members`; only it assigns people to groups) on `/admin` (`/api/admin/...`).
- **Sessions** (`server/auth.ts`): an http-only `dbd_session` cookie holding a random token; `sessions` stores only its SHA-256.
  Changing a password ends the account's other sessions. `currentUser()` serves pages and route handlers; `handle()` +
  `HttpError` turn permission failures into JSON 401 / 403 / 404. No proxy/middleware: every page and API route checks itself.
- **Ownership**: `folders.owner_id` and `designs.owner_id` (migration `migrateOwners`, additive with a `.before-owners-*.bak`
  backup; existing rows → 0). A tree holds one owner's items: a new item inside a folder belongs to the folder's owner, and
  moves across owners are refused. Simulation files live in `data/simulation/<owner id>/<design id>.db` (older files in
  `simulation/` are moved there on first use; a deleted user's folder moves to `0/`). Diagram settings are per user
  (`app_settings` key `viewOptions` for 0, `viewOptions:<id>` for others).
- **Sharing** (`domain/access.ts` = the pure rules, `server/accessRepository.ts` = loading them): a folder or design either has
  a config of its own (`acl_nodes` row) with grants in `acl_entries` — subject `public` (anyone, no login) / `registered` (any
  logged-in user) / `user` / `group` (custom), each `view` or `edit`, several per item — or inherits from its folder. The
  nearest config up the tree decides; none anywhere = private; a config with no grants = private. The strongest matching grant
  wins. The owner and the super admin always have `owner` access. Rules of use: view = open, versions, copy; edit = save,
  rename, versions, restore, simulation; owner = create inside, move, delete, share. `accessFor` / `accessMap` compute it;
  `accessRepository.files(viewer, owner)` returns only visible items (a folder whose parent is hidden shows at the top, and
  the hidden parent's id is not sent). Deleting an item, user or group removes its configs / grants.
- **Addresses** (`domain/access.ts`): `/files/<owner id>/<slug-idkey>/…`, each segment the item's slugged name plus the first
  10 hex digits of its id. `resolveSegments` walks the path by id key (names are ignored, so renames keep links working) and
  falls back to the last segment alone (moved folders, or folders the viewer cannot see). The files view changes folder with
  `history.pushState` and derives the open folder from `usePathname()`. `/designs/<id>` redirects to the design's address.
  Anything the viewer may not open renders `NoAccessTemplate` (log in / home links). A view-only editor sets the store's
  `access` to `"view"`, which keeps it in View mode (no Edit, no Simulate, no save / restore).

## Grid and layout (`domain/layout.ts`)
Unit = 10px (`GRID`). Header = 40, row = 30, group header = 30, widths are multiples of 10, positions are snapped on move/import.
`layoutTable(table, opts)` (use `tableLayout(data, table, extra, settings)` to get the foreign keys from the design) returns each row's offset and an `anchorY` per column; collapsed groups and hidden (logical view) columns
anchor their lines to the group header / table header, so lines never point into empty space.

`layoutTable` is the single source of truth for the tabular layout: column widths (from content, or the fixed width),
wrapped text (`domain/textMetrics.ts`, a deterministic DOM-free estimator so server and client agree), row heights (rounded
to the grid) and line anchors. `TableCard` renders the pre-wrapped lines verbatim, so drawing and routing always agree.
Layout rows carry their nesting `depth` (and `groupId` / `parentId` of the enclosing group). With `LayoutOptions.indent` (the
table view passes `DETAIL_INDENT`) the name cell makes room for `depth * indent` px, and `TableCard` (same `indent` prop) shifts
each nested row right by that much, so a group's content sits a little to the right of its header; type and later cells stay aligned.
`LayoutOptions.descriptionStyle` is `"inline"` (canvas default: description lines, then enum pills, under the name, spanning the name+type cells) or `"column"` (table view: description and enum values each get a column; `detail` adds a details column). The key cell is stacked (PK / FK / UQ NN AI), so FK columns must be passed in (`fkColumnIds`). `collapsedIds` lets the dialog collapse groups independently of the stored flags.
Toggling attributes/descriptions or the width mode therefore changes table sizes and line anchors consistently. `layoutTable(table, { expandAll: true })` ignores logical view / collapsed groups (table view).

## Line labels
`Relationship.labelPos` is `null` (automatic: middle of the line, kept clear of tables by `pickLabelSpot`) or `{ from: "start" | "end", distance }`
(px along the line from the foreign-key / referenced end). `placementPoint` turns it into a point (clamped onto the line);
`nearestPlacement` converts a pointer position into the nearest on-line, grid-snapped placement from the nearer end. Distances are
measured from an end (not as a fraction) so the label does not drift when the line gets longer or shorter.
`RelationshipLayer` draws in two layers: `under` (tables are drawn above it: all lines, markers, non-selected labels) and `over`
(`z-20`, above the tables: only the selected relationship's label and adjusting dot). Label drags use window listeners because selecting
moves the label between the layers. The hovered relationship lives in the store so both layers highlight together.

## Selection
`Selection` also has `tables { ids }` (2+ tables: Ctrl+click, Ctrl+A, the rectangle). `selectTables` / `toggleTableSelection` / `selectAllTables`
normalise 0 / 1 / many; `moveTables`, `updateTables`, `setTablesGroup`, `deleteTables` are single changes. `Canvas` owns the rectangle
(live selection against `tableBoxes`) and Space/middle-button panning; `TableNode` drags the whole selection (`TableCard.onSelect` passes
the pointer event so Ctrl/⌘ can be detected). `hideGroups` is a view option handled in `layoutTable` (flat column list).
`Selection` is `table | relationship | column | group`. `TableCard` reports pointer-downs per part (header / table description -> table,
row -> column / group); `SidePanel` renders the full `TablePropertiesPanel`, or only `ColumnPropertiesPanel` / `GroupPropertiesPanel`.

## Drag & drop (Properties panel)
HTML5 drag events on the grip handles. `TablePropertiesPanel` turns the hovered row + cursor position into a plan
`{ container: groupId | null, before: id | null }` and calls the store action `moveNode`, which removes the node and inserts it
before `before` in the target container (a group is never moved into itself or one of its sub-groups). Covered by `store/moveNode.test.ts`.

## Line routing (`domain/routing.ts`)
`routeRelationship` produces orthogonal points only:
1. tables side by side (gap ≥ 2 cells): leave right side → one vertical run on a grid column → enter left side (or mirrored);
2. horizontally overlapping tables / self reference: loop out around the right edges.
The vertical run's x can be shifted by `bend` (grid cells), dragged via the handle on the selected line.
`roundedPath` converts the points to an SVG path using arcs (`radius = min(cornerRadius, seg/2)`) so corners are rounded and
segments stay axis-aligned. All route points are multiples of the grid (unit-tested in `routing.test.ts`).

## Autosave (`lib/designApi.ts`)
`scheduleSave()` (called from a store subscription, not a React effect) arms one 300 ms timer; `pump()` runs a single-flight loop
`while (hasUnsavedChanges()) PUT latest state` so edits made during a request are coalesced into one follow-up with the newest
state. `synced = {seq, rev}` plus the store's `loadSeq` say what is stored; failures retry with backoff; `saveNow()` (Save version,
History) awaits the loop. Covered by `lib/autosave.test.ts` (fake timers + fake network: never overlapping, latest-state-only, no
starvation, retry, read-only versions never save).

## Editor state and persistence
`useEditor` (Zustand+Immer) holds `data`, `meta`, selection, viewport. Every persisted mutation bumps `rev`;
`EditorTemplate` debounces (700 ms) a `PUT /api/designs/:id` and shows Saved / Saving / Failed in the menu bar.
Viewport (pan/zoom) and selection are not persisted.

## Import / export
- SQL: see `SQL_COMMENT_PROTOCOL.md`. Export emits `CREATE TABLE`s, then `ALTER TABLE ADD FOREIGN KEY`s (order-independent, cycle-safe).
  Import uses a small tokenizer + recursive parser that keeps comments in the token stream so tags bind to the next element.
- JSON protocol: `docs/JSON_PROTOCOL.md` is the normative description; `lib/jsonValidate.ts` implements its consistency rules and `lib/jsonProtocol.test.ts` parses the document's own example and checks the documented defaults / importer behaviour against the code.
- JSON (`lib/json.ts`): `{ format: "dbdesigner", version: 1, design, tableGroups[], tables[] (with x,y,width,height), relationships[] (with route.points, sides), scenarios[], scenarioItems[] (ordered tree of scenario refs and nested scenario groups, like a table's items) }` — no settings.
  Route data is informational on export; on import routes are recomputed from `bend` and table positions.

## Database simulation
The **Simulate** button (menu bar) builds a real SQLite database from the design: `data/simulation/<design id>.db`
(next to the design database, so `DB_PATH` moves it too; ignored by git). `lib/sql/sqlite.ts` is pure: `sqlitePlan` maps the
design to SQLite (types kept as written, the single auto-increment PK becomes `INTEGER PRIMARY KEY AUTOINCREMENT`, enum
values become `CHECK … IN`, common defaults such as `NOW()` / `gen_random_uuid()` are translated, foreign keys to non-unique
columns are left out with a note), `sqliteSchemaText` is the schema fingerprint, `seedStatements` replays the dummy rows in
step order (update / delete use the `where`, else the PK values; never a table-wide change).
`server/simulation.ts` creates / keeps / rebuilds the file: it is rebuilt only when the fingerprint (stored in its
`_dbd_simulation` table) differs — positions, colors, descriptions, groups, scenarios and dummy data do not count — or on
"Reset data". Expressions SQLite rejects are dropped one by one with a note; the build happens in a temp file that is then
renamed. Deleting a design deletes its simulation file.
API: `POST /api/designs/:id/simulation` (`{ reset? }`), `POST …/simulation/query` (`{ sql }`, several statements, at most
1000 rows per result), `GET …/simulation/rows?table&page&size`, `POST …/simulation/rows` (`{ table, values }`).
Client: `lib/simulationApi.ts` (`useSimPage` pages a table); store `simulation { status, info, dataRev }` (view state).
The left and right panels each keep one shown / hidden state across both modes (`scenarioPanelOpen`, `panelOpen`). While it is on, `SidePanel` renders `SimTablePanel` (the selected table's rows, compact and
paged; the menu button reads "Values"), the left panel is `SqlPanel` instead of the Scenarios panel (the left menu
button reads "SQL"; Ctrl/⌘+Shift+B toggles it; tabs from `lib/sqlTabs.ts`: each tab has its own query and result; texts
kept per design in localStorage), and the opened table (`detailTableId`; double-click a table) shows
`SimulationDataView` (paged rows, `SimRowFormModal` to insert) instead of `TableDetailPanel` — turning the simulation off
shows the same table's table view. Covered by `server/simulation.test.ts` (temp `DB_PATH`).

## Data dictionary
`lib/dataDictionary.ts` builds the document as **blocks** (heading, paragraph, table...). Table blocks keep their header/rows.
`lib/mdRender.ts` renders each block with `marked`; raw HTML is escaped (only `<br>` is allowed), unsafe link schemes and images
are dropped, so user-entered text cannot inject markup. Each rendered block is wrapped in `data-block="<index>"`, and
`lib/mdSelection.ts` maps the browser selection back to the blocks' source Markdown on `copy`. `DataDictionaryModal` +
`molecules/FullScreenModal` provide the UI; it recomputes from the editor store, so it always reflects the latest edit.

## Testing
`npm test` (Vitest): versions (numbering, immutability, restore, cascade) against a temp SQLite file, SQL round trip (groups, descriptions, flags, FKs, header), plain SQL import, routing is orthogonal and on grid.

## Theme (light / dark)
- `lib/themeBoot.ts` (server-safe constants + `THEME_BOOT_SCRIPT`, inlined in `<head>` by `app/layout.tsx`) sets `<html class="dark">`
  and `color-scheme` from the `dbd_theme` cookie before paint; `lib/theme.ts` (`useTheme`) changes it at runtime (cookie, live OS
  changes for "system", BroadcastChannel to other tabs); `lib/themeMenu.ts` is the shared Theme submenu.
- `lib/theme.ts` also exports `useResolvedDark()` — "system" resolved and watching the `dark` class on `<html>`, so it follows every
  way the theme can change — which `molecules/ThemeToggle` (the day / night / system icon switch in both top bars) uses for the System tooltip.
- `globals.css` implements dark mode by **remapping Tailwind's colour variables** under `html.dark` (white/slate-50…200 → dark
  surfaces, slate-400…950 → light text, light tints of accent colours → dark tints, their deep shades → light), plus a few targeted
  class overrides (`text-white`, `text-blue-600/700`, …). Use `dark:` (custom variant on `.dark`) only for real exceptions
  (modal backdrop, dark chips). Canvas inline colours use CSS variables (`--paper`, `--grid-minor/major`, `--label-*`, `--zebra`).
  **A shade used but not remapped keeps its light-theme value**, which is how dark-on-dark text creeps in (`text-violet-800` on
  `bg-violet-100` made the Tx / Sub / Action / Step headers unreadable). To check: list every `text|bg|…-<color>-<shade>` in `src/`
  and compare it with the `--color-*` names under `html.dark` — a shade ≥ 600 used as text, or ≤ 200 used as a background, must be
  remapped or have a targeted override.
- Two more things a palette remap cannot express, so they are variables of their own:
  - **Tints of a table's colour** (`--tint-card/row/head/guide/select`, used by `TableCard` through `color-mix(… var(--tint-x), var(--paper))`).
    The same percentage separates far less over a dark surface than over white, so the dark theme roughly doubles them — otherwise
    column groups and their column boxes all collapse into one flat dark tone. `--ink` is what a colour is mixed with to make an
    icon read on its own tint (black in light, white in dark).
  - **Hover feedback**, which darkens in the light theme (`brightness-95`, `bg-black/10`) and therefore has to *lighten* on dark
    surfaces: overridden under `html.dark`.
