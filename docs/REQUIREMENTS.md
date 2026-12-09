# Requirements

## Goal
A small Next.js web app to design database schemas visually (similar to drawDB), persist them in SQLite, and move
them in and out as ANSI SQL or JSON without losing the extra documentation metadata.

## Pages
1. **Design list** (`/`) – CRUD for designs: create, open, edit info (name / short / long description), delete,
   plus *Duplicate* (copies the latest state into a new design named "<name> (copy)", "(copy 2)", …; version history is not copied)
   and *Import SQL / JSON* to create a design from a file. Designs are arranged in a tree of **virtual folders** (see below).
2. **Editor** (`/designs/[id]`) – opened from the list. Canvas + side panel + menu bar.

## Functional requirements

### Folders and layout (home page)
- **A click opens**: clicking a design opens it in the editor, clicking a folder shows it in the main area (in the explorer on
  the left it also unfolds it). There is no separate *Open* button on a card, a row or a tree line.
- Selecting is the deliberate gesture: **Ctrl/⌘+click** toggles an item, **Shift+click** takes a range, the **Select** button in
  the toolbar turns on checkbox mode (where a plain click toggles instead of opening), and **Esc** clears the selection. None of
  those open anything. The ⋯ menu, a folder's chevron and the checkbox keep their own behaviour.
- Designs live in **virtual folders**: folders can hold folders (any depth) and designs; anything not in a folder is at the
  top level (*All designs*). Folders exist only in the app database and never create anything on disk.
- **Explorer panel** (left, VS Code style): the whole tree of folders and designs. Clicking a folder shows it in the main
  area (and unfolds it), the chevron folds it, clicking a design opens it. Toolbar: new design / new folder (in the selected
  folder), collapse all. The panel is resizable (drag the splitter, double-click to reset) and is shown / hidden with the
  panel button at the left of the top header (or *View → Show explorer panel*). Hidden on phone-sized screens.
- **Back** button (left of the path, shown inside a folder or when there is history): returns to the previously viewed
  folder, or up to the parent when there is no history. Also Alt+← (Windows/Linux), ⌘[ / ⌘← (Mac) and the mouse back button.
- **Main area**: path (breadcrumbs) and title of the current folder, then a white **documents region** (fills the remaining
  height) holding its contents. Right-click its empty space for *New design*, *New folder*, *Import SQL / JSON* (all into
  the current folder), *View* (layout), *Sort by* and, inside a folder, *Rename this folder*. Contents use one of three **layouts** —
  **Grid** (same-sized cards; with *Folders first* the designs start on a new row after the folders; a folder card shows its
  description, or a preview of what it holds), **List** (a details table: Name, Description, Tables, Updated; headers sort),
  **Tree** (the current folder as an expandable tree). Switch with the Grid / List / Tree buttons or the *View* menu.
- **Sort** by last updated, name, table count or date created. **Folders first** (on by default; toolbar checkbox or right-click →
  Sort by): folders (by name) before designs. Off: folders and designs are mixed in one sort order (A folder, b design, C folder;
  for table count a folder counts the designs inside it). Applies to every layout and the explorer.
- **Search** finds designs (name or short description) and folders (name) anywhere below the current folder; Grid / List
  show each match's location, Tree shows the matches with the folders leading to them.
- New design / New folder / Import create the item **in the current folder** (or the folder whose menu was used).
- Actions by **right-click** or the **⋯** button: folders — Open, New design here, New folder here, Rename, Move to…, Delete;
  designs — Open, Edit info, Duplicate (the copy stays in the same folder), Move to…, Delete.
- Move by **drag and drop** onto a folder (explorer, cards, list or tree rows, breadcrumbs), onto empty explorer space
  (top level) or empty space in the documents region (the current folder), or with *Move to…*. A folder can never be moved into itself
  or one of its sub-folders. The folder tree is stored separately from the designs and only references them by id, so moving a
  design between folders never changes the design (not its content, not its *updated* time).
- **Home page items** (cards, rows, explorer entries): a click only selects (clicking the only selected item again deselects it);
  **double-click opens** (folder → shown in the main area, design → editor). The *Open* buttons, ⋯ menus and chevrons act on a
  single click, and Enter on a focused item still opens it. In Tree view the chevron folds a folder.
- **Multi-select** (main area in every layout, and the explorer): **Ctrl+click** (Windows/Linux) or **⌘+click** (Mac) toggles
  an item (on a Mac, Ctrl+click adds an unselected item; on a selected item it is the system right-click and opens the selection menu), **Shift+click** selects a range in the visible order, a plain click clears the selection and opens as usual.
  The **Select** button turns on checkboxes (a plain click then toggles). Keyboard: **Esc** clears, **Ctrl/⌘+A** selects
  everything shown, **Delete** (or ⌘⌫) deletes the selection after confirmation. While items are selected a bar shows the count
  with *Move to…*, *Delete…*, *Select all*, *Clear*; right-clicking (or ⋯ on) a selected item acts on the whole selection, and dragging a
  selected item — by the card / row or by its name — drags them all (the drag image shows "N items"). Bulk delete removes the selected designs permanently; for selected folders only the folder is
  removed (unselected contents move up a level).
- Folders have an optional **description** (New folder / *Edit name & description…*). It shows under the folder title, on
  folder cards and rows (list: Description column; tree: after the name; explorer: tooltip) and is matched by search.
- **Deleting a folder never deletes designs**: its designs and sub-folders move up to its parent.
- Layout, sort, explorer visibility / width, current folder and folded folders are remembered **per browser** (localStorage
  `dbd.home.prefs`, `lib/homePrefs.ts`), not in the database.

### Theme
- **Light**, **Dark** or **System** (follows the OS, live), chosen from *View → Theme* (home page and editor) or *Settings → Theme*
  (home page). Both top bars also carry a **three-way switch** — day, night, system — as three icons (no labels) once the bar is
  wide enough (md+), with the current one marked. The *System* icon's tooltip says which side it currently resolves to. The menus
  keep the same three with their names, so the switch is never the only way to change the theme. It applies to every page of the app, is remembered per browser (cookie `dbd_theme`, default Light), is set before the
  first paint (no flash) and is shared by open tabs. Exports (SVG, PNG, print / PDF, draw.io) always use the light colours.

### Home page menu and settings
- The home page has a top menu with only what applies without an open design: **File** (New design, New folder, Import SQL / JSON),
  **View** (home layout + explorer panel, then the global view options) and **Settings** (the same *Diagram settings* dialog as inside a diagram).
- Diagram settings are **software-wide** (see *Views*): changes made here apply to every diagram, and changes made in
  a diagram show up here. Design-only menus (Data dictionary, Save version, ...) are intentionally not shown on the home page.

### Designs
- Each design has `name`, `shortDescription`, `longDescription`. Short/long descriptions are exported as comments at the very top of the SQL.
- Stored in SQLite (`data/designs.db`), autosaved from the editor (debounced).

### Tables
- Create, rename, delete, drag on the canvas (snaps to the 40px placement grid), set width.
- Extra fields: **short description**, **detailed description**, **color**.
  - The diagram (canvas table, SVG / draw.io export) shows only the **short** description (with *Show descriptions*); hovering
    the table's description line shows both. The **table view** (detail) shows the short description, then the detailed one.
  - The data dictionary lists the short description in its overview and both (short as a quote line) in the table's section;
    SQL writes the short one as `-- @table.short:` and the detailed one as the comment lines under `CREATE TABLE`
    (native `COMMENT ON TABLE` uses the detailed one, or the short one if there is no detailed one).
  - Existing designs: their table description is kept as the **detailed** description; the short one starts empty.

### Columns
- Fields: `name`, `dataType`, **primary key**, **foreign key** (a reference to another table's column; drawn as a line),
  `notNull`, `unique`, `autoIncrement` (identity), `default`, `check`, **description**, **logicalErd** (boolean).
- `enumValues` (comma separated) is shown as `enum(a, b)`.
- **Custom order**: the order is whatever the user sets (move up/down); never auto-sorted.
- **Column groups** inside a table: each has `name`, **description**, can be **collapsed**, and holds columns.
  Columns may also exist outside any group. Columns can be moved between groups.

### Relationships (lines)
- Always **orthogonal** (horizontal/vertical only, never diagonal) and every point lies on the grid.
- Every bend is drawn with a **rounded corner** (configurable radius).
- **Labels can be moved by hand.** Press on a label and drag: the label slides **along the line** — its centre always lies on the line
  (snapped to the grid), however far the pointer strays from it, so it can go up / down on vertical runs and left / right on horizontal
  ones. This lets you pull apart labels that overlap. The position is stored as a distance **from the nearer end** of the line (the foreign-key
  table or the referenced table), so a label stays beside that end when tables move or resize. The relationship's Properties show the
  position and a **Reset** button (back to automatic).
- **The adjusting dot sits on the placement grid.** It lies a quarter of the way down the line's middle run (clear of the label's
  default spot) and on a grid crossing, like everything else that is placed by hand; dragging it moves the run one grid square at a
  time. A run too short to hold a grid line keeps the dot on the line instead. A straight line has no dot — there is no run to adjust.
- **The selected relationship is always on top.** Its label and its **adjusting dot** (drag it to move the line's middle run) are drawn in a
  top layer above every other line, label and table, so they can always be grabbed even when something else covers them. A label that
  overlaps another can be raised by selecting its line.
- A line and its label box are one target: hovering either highlights both, and clicking either selects the relationship (labels are
  drawn above all lines, so they stay clickable where lines overlap).
- Tables are drawn above lines, so a label box is **never hidden under a table**: if a table covers the label's normal spot (the middle
  of the line), the label slides along its line to the nearest spot no table covers, and returns when the table moves away
  (`pickLabelSpot` in `domain/routing.ts`). Like the line ends and crow's feet, it stays visible next to the tables.
- Optional annotation (label) on the line, `ON DELETE` / `ON UPDATE` actions, and a manual *bend* (drag the dot of the selected line).

### Right-click (canvas and table view)
- **The browser's own menu never appears** in the app, except in text fields (where it is the only way to paste or fix a
  spelling with the mouse). Right-click is the app's gesture: where it opens nothing, the press still does what a press does
  (on the canvas it selects what is under it, exactly like a left click).
- **On a table / column / column group** (tables layer): a small panel at the pointer with that thing's basics —
  name, description, colour and *table group* for a table; name, type and description for a column; name and description for a
  group — plus **Duplicate** and **Delete**. Edits are ordinary edits: they show on the canvas as they are typed and undo as one
  step. In View / Simulate / an old version the panel still shows the fields, with nothing changeable.
- **Duplicate** copies: a **table** beside the original (columns, groups and indexes; *not* its relationships or dummy rows —
  a foreign key and a `(txNo, subTxNo)` pair each belong to one place in the design); a **column** right after the original; a
  **group** with everything in it, right after the original. Copies are named `<name>_copy` (`_copy_2`, `_copy_3`… when taken),
  and a copied column is never a second primary key or identity column. A duplicated group's columns are renamed too, so column
  names stay unique in the table.
- **On a region** (region layer): label, description, colour and *Delete*.
- **On empty canvas**: *New table here* — the table lands where the pointer was.
- **In the table view**: a right-click opens the row for editing in place, the same as a double-click (the header, a column —
  on the cell that was clicked — or a group).

### Canvas interactions
- Drag a table header to move it; drag the table's **right edge** to set a fixed width (snaps to the placement grid, min 160px).
- Two grids, deliberately different: the **placement grid** (40px — the squares drawn on the canvas, with a heavier line every
  5th) is what everything the user places lands on: a table, a region corner, a fixed table width, and a line's middle run with
  its adjusting dot. The **layout quantum** (10px) is what table row heights, automatic widths, line clearances and a
  relationship's stored `bend` are counted in, so making the drawn squares coarser never reshapes a table.
- **Double-click** a table to open its **table view**. It is not a dialog: it fills the canvas area *under the top header* and the
  **Properties panel stays visible and usable** next to it (opening it selects the table; clicking a column or group in it selects
  that, and edits in the panel show up immediately). Click a group to hide/show its columns; *Collapse groups* / *Unfold groups*
  buttons; text can be selected and copied. It shows the table completely (all columns incl. those hidden by the logical view,
  all groups expanded, all attributes, descriptions and references) regardless of view settings. Close with the big **Close** button (like the data dictionary) or Esc.
  - **Copy Markdown** copies the Markdown of just this table (as in the data dictionary).
  - **Export SQL** opens the Export SQL dialog for just this table: its `CREATE TABLE`, indexes and the foreign keys it holds
    (`ALTER TABLE … FOREIGN KEY`, including to tables that are not exported). The same options apply.
- A colored table gets a light tint of its color as background.

### Background regions (the polygon layer)
- The canvas has three layers: the **blank background**, the **region layer** above it, and the **tables** (with their
  relationship lines) on top. A **Regions** button in the top bar, just left of the Edit / View / Simulate switch and separate
  from it (it changes what the pointer does, not what may be changed), puts the pointer on the region layer and back. It shows
  how many regions the design has, and is offered in **Edit mode only** — leaving Edit, starting the simulation or opening an
  old version puts the pointer back on the tables layer, and nothing can put it on the region layer while the design is
  read-only. Switching layers clears the selection.
- While the **region layer** is picked it is drawn **above the tables**, so regions can be outlined over the diagram without the
  tables getting in the way. On the tables layer, regions sit **behind** everything as a backdrop and cannot be clicked.
- A region is an **irregular polygon**. There is **no tool to pick**: what the pointer does follows from the gesture.
  - **Press and drag on empty canvas** drops the first corner (on the nearest grid crossing) and starts outlining. A press that
    does not move is an ordinary click, which just clears the selection.
  - While outlining, **each press adds a corner**, and the rubber band shows the edge to the pointer and the edge that would
    close the shape.
  - The shape **closes itself**: **Enter**, a **double-click**, or clicking the **first corner** finishes it, and an outline left
    open is closed from the last corner back to the first. **Esc** throws the outline away (and the pointer picks regions again),
    **Backspace** takes the last corner back. An outline that never reached 3 corners is simply dropped.
  - With no outline in progress the pointer **picks**: press a region to select it, drag to move or reshape it.
- Body and border share **one colour**, each with its own strength (sliders in the Properties panel, with a live preview, plus
  the border width). The region has two looks, from one colour and the same two numbers:
  - **see-through** — the same colour with its translucency in the colour itself (`rgba(...)`, never an `opacity` /
    `fill-opacity` attribute) — whenever something behind a region has to stay visible through it: **while the grid is shown**
    (the grid is drawn under the regions, so it carries on through them) and **while the region layer is picked** (it sits
    above the tables then, so the tables a region is being drawn over stay visible).
  - **finished / solid** — the colour mixed into the paper, nothing showing through — on the tables layer with the grid off,
    in the properties preview and in the **SVG** export. Regions sit behind the tables there, so the tables are unaffected,
    and the canvas and the exported file show the very same colour.
- A region has a **label** (the biggest text on the canvas, in the region's own colour) and a **description**, which is always
  in its tooltip and is drawn on the diagram only when the region's own **Show it on the diagram** is ticked — in the Properties
  panel or in the right-click menu. The diagram-wide *Show descriptions* setting is about tables and columns, not regions.
  - **With the description shown**, the label and the description sit together in a **box** (rounded, tinted in the region's
    colour), so the sentence has something to stand on.
  - **Without it**, only the label is drawn, unboxed, floating on the region.
- **The label can be dragged**, and where it ends up decides how it behaves — the two sides are asked for different things:
  - **Dropped inside the region**, it stays where it was put — anywhere in the region — but is held off the border by the
    **same clearance an outside label gets**, so it never touches the edge: pushed toward one, it stops a gap short of it,
    and in a corner both edges hold it off. A region too small to hold its label with that clearance centres it. The spot is
    kept as an offset from the region's middle, so the label travels with the region when it is moved or reshaped.
  - **Dropped outside**, it goes to the nearest spot on the **outline** and slides along it, like a relationship's label along
    its line (the position is a distance along the outline, which wraps). It is never drawn **on** the outline: the whole block
    is held clear of the edge. How far depends on the angle of the edge — a wide label beside a steep edge has to move much
    further than beside a flat one — and a corner just past the label pushes it on a little further still. On top of that
    clearance there is a **gap**, plain air between label and border, a setting (0..48px, 14 by default) counted from the
    outside of the border however thick it is.
  - Dragging in and out of the region therefore moves the label between the two behaviours. The Properties panel says which
    one it is on, and **Reset** puts it back in the middle. The Properties panel says which, and **Reset** puts it back
  in the middle of the region. The SVG export draws it exactly where the canvas does.
- With no outline in progress: click a region to select and edit it, drag it to move the whole shape, drag a **dot** to move a
  corner, drag a **square** (an edge's middle) to move that **whole edge** — both its corners, in x and y — and double-click a dot —
  or right-click it and choose *Delete corner* — to remove one (never below 3; the menu shows the button disabled then).
  **Right-click anywhere else** on the selected region (its body, an edge square) or on empty canvas while a region is
  selected: the region's menu offers **＋ Add corner here**, which puts a corner there (snapped) in the nearest edge. Delete removes
  the selected region. Paint order within the layer: *Send to back* / *Bring to front*.
- A region is **decoration, not a grouping**: the tables inside it are not members of it and nothing about them changes
  (that is what table groups are for). Deleting a region never touches a table.
- Regions are part of the design: saved, versioned, undoable, in the JSON export / import and in the **SVG** export (drawn
  behind the tables, in the finished solid colours — the canvas, the panel preview and the export all paint from one function).
  SQL and draw.io carry no regions; a SQL import keeps the design's existing ones. *Fit* includes regions in the view. On the right, the Properties panel lists the regions when
  nothing is selected.

### Table groups
- Concept separate from column groups: a **table group** has a name and description and clusters whole tables.
- In the table's Properties: a *Table group* selector (none / existing groups / **+ New group…**), and, for the selected
  group, editable name + description and *Delete group* (its tables become ungrouped). Groups are shared by all their tables.
- Reflected in the **data dictionary** overview: each group is a bold row (name | `N tables` | description) followed by its
  tables; ungrouped tables follow under a bold **Ungrouped** row. The overview's counts column is called **Contains**
  (`3 tables` for groups, `5 columns` for tables). The table sections follow the same order, under a `## <Group> Tables` heading per group.
- Stored in the design (`tableGroups`, `table.groupId`), exported to SQL/JSON and restored on import (see `SQL_COMMENT_PROTOCOL.md`).

### Table appearance
- On the canvas a table is a grid with three columns: **key** | **name** | **type**.
  - The **key cell is one line**, only what applies, side by side: `PK`, `FK`, then the `UQ` / `NN` / `AI` tags.
  - Under the column name, in the same column: the **description** (small grey text), then the **enum values** as highlighted pills
    (like the UQ / NN tags). Long text wraps and the row grows; table and group descriptions stay as a grey line under the header / group name.
  - **Every part is a whole number of canvas squares high** (the 40px placement grid; at least one): the header (a long
    name in a narrow fixed-width table wraps onto more squares), the short description, each group row and each column
    row. A column with a one-line description (or none) is one square; a longer description or enum pills take two or
    more. Text is centred in its squares, and relationship lines attach in the middle of a row's first square. Tables
    sit on the grid, so their rows line up with the squares. The SVG / draw.io exports draw the same layout; the detail
    view keeps its own (stacked key cell, compact rows).
- In the **double-click detail dialog** the same key cell is used, but **description**, **enum values** and a **details** column
  (foreign-key target, default, check) are **separate columns**. A group is collapsed / expanded by **clicking** it, or with the
  *Collapse groups* / *Unfold groups* buttons.
- **Width**: per table, *Auto* (default; grows with content, description width capped) or *Fixed* (set in the panel or by
  dragging the table's right edge). Existing tables default to Auto.

### Selecting and moving tables
- **Ctrl/⌘+click** a table to add it to / remove it from the selection. **Ctrl/⌘+A** selects every table (not while typing in a field or
  with a dialog open). **Dragging on empty canvas** draws a selection rectangle that selects the tables it touches
  (Ctrl/⌘/Shift while starting it adds to the current selection). Panning is Space + drag, middle-mouse drag, or the wheel.
- A **selected table** gets a thick border in its own table colour with a soft outward glow of the same colour (every table of a
  multi-selection). Selecting a column or group inside a table keeps the lighter outline.
- **Click to select, click again to deselect, double-click to open** (canvas: a table, or a column / group in it; double-click
  opens the table view). The deselect waits a moment, so the first click of a double-click never drops the selection; a drag, a
  Ctrl/⌘/Shift click, the group chevron and the resize handles never deselect.
- **Spotlight:** while a table (or a column / group in one) is selected, the rest of the canvas — other tables, lines, grid — is
  dimmed (fades in / out). The dimming ignores the pointer: other tables can still be clicked, and clicking empty canvas deselects.
  Both **whether it dims** (also in the View menu) and **how strongly** are settings; the strength stops at **50%**, so the diagram
  being pushed back always stays readable. The colour follows the theme; only the strength is the user's. The on / off setting is
  about picking things **on the diagram**: it does not govern the spotlight behind a focused scenario step (below).
- Dragging any selected table moves **all** selected tables together (one change; lines follow). A plain click on one table of a
  selection selects just that table.
- With several tables selected the Properties panel shows only what they share: **color** and **table group** (a "mixed" state when
  they differ; changes apply to all), plus *Delete N tables* and *Clear selection*.
- **Ctrl/⌘+S** opens the *Save version* dialog (and suppresses the browser's own save dialog); ignored while an old version is open.

### Properties panel (right side)
- Can be hidden/shown with the button at the right of the menu bar, the ✕ in its header, or **Ctrl/⌘+B** (remembered, see *Views*).
- **What it shows depends on what you click** on the canvas:
  - a **column row** -> only that column's properties (with a link back to the table);
  - a **group row** -> only that group's properties (name, description, collapsed, add column, move, delete);
  - the **table title or description** -> everything: table, table group, width, all column groups and columns.
  - (On the canvas a group's ▶/▼ chevron collapses it; clicking the rest of the row selects it.)
- Table name, description, color, width and the column / group editors.
- **Group view** also lists and edits the group's own columns (full column editor for each, add / delete / move).
- **Foreign key** is set in two steps: 1) pick the reference **table**, 2) pick the reference **column** — only primary-key /
  unique columns of that table are offered (a table with a single such column is selected automatically).
- **Drag & drop** with the grip handle (⋮⋮): reorder columns, drag columns into or out of groups, and reorder groups
  (groups cannot be nested). Up/down arrows remain as a keyboard-friendly alternative.
- **Collapsible sections** (table view of the panel): *Columns*, each column group, *Indexes* and *Dummy data* collapse
  with their ▶ chevron; **Collapse all / Expand all** above *Columns* does all of them at once. Collapsing a group here
  does not collapse it on the diagram (that is the separate ⊟/⊞ button). The state is view-only, shared by all tables,
  never saved.

### Dummy data
- Every table can hold sample rows, edited in the table view's **Dummy data** tab (opened with *Edit rows* in the panel).
- Each row has two extra fields typed by the user: **transaction no** and **sub-transaction no**. A new piece of work gets
  the next transaction no; the rows of one ACID transaction share the transaction no and number their steps with the
  sub-transaction no. Nothing is numbered automatically — rows can be entered in any order.
- Rows missing a number are highlighted amber; a (transaction, sub-transaction) pair used twice in the design is red.
- Foreign-key cells suggest the values typed in the referenced column's dummy rows. Empty cell = NULL.
- Every row has an **action** — *create* (insert), *update* or *delete* — and, for update / delete, a **where**
  condition saying which row (e.g. `id = 100`; empty is flagged amber). An update row holds only the columns it changes
  (empty cells read "unchanged"); `column = value` terms joined by AND are understood, so the tool can replay the
  table's earlier rows to know a record's state before an update or delete (without a where, the row's primary key
  is used).
- Every row also has an optional **name** and **description**, edited together in one **Step** column (what the
  row does, shown in the Scenarios panel). Tx no, Sub tx and Step are bookkeeping, not table data: they have their own
  violet header and tint, and a heavier line separates them from the table's columns (also in the Scenarios panel).

### Scenarios panel (left side)
- Shown / hidden with the button in the menu bar, its ✕, or **Ctrl/⌘+Shift+B** (remembered like the Properties panel).
- A scenario has a **unique number**, a name, a description and a set of **transactions** (transaction nos of the
  dummy data, picked as chips or typed).
- Scenarios can be put in **scenario groups** (a title and a description). Groups work like column groups: a group
  holds an **ordered** list of scenarios and sub-groups (mixed, any depth), and a scenario is in one place only. The
  panel shows the tree in that order (group: title, sub-group and scenario counts, collapsible description, ▶ shows /
  hides its contents; groups start collapsed). **Drag** a scenario or a group (press on it and move) to reorder it or
  move it into / out of a group, groups into other groups too — the same drop rules as columns in the table view
  (top / bottom half of a row = before / after it; the middle of a folded or empty group = into it; below the list =
  the end, outside any group; Esc cancels). A scenario's / group's properties can also move it to another group (at
  its end). Deleting a group keeps its contents in its place. Selecting a group highlights the tables of every
  scenario in it, sub-groups included. The folder button adds a group, ＋ adds a scenario.
- Apart from dragging, the panel is **read-only**: it lists each scenario's number and full name (wrapped, never cut), its transaction and
  row counts, and a **collapsible description** (per scenario or group, or all at once).
- **Resizable**: drag its right edge (200–640px, remembered in the browser; double-click resets, ←/→ when focused).
- **Click** a scenario to select it (click again to deselect). The canvas then highlights the tables its
  transactions write to (green outline) and dims the other tables and the lines not between two of its tables.
  **Double-click** selects it and unfolds it (there is no separate full-screen scenario view: its steps are shown
  in the panel).
- A scenario's ▶ **unfolds it in the panel** into its description and its steps **in the order they happen**
  — by transaction no, then sub-transaction no — as blocks of one table each: consecutive rows of the same table stay
  in one block, and when the story moves to another table and later comes back, the first table appears again as a
  new block (A → B → A). Each block shows the table, its step range (e.g. `T1.1 – T2.3`) and a compact Tx / Sub /
  Action / Step / column grid, one line per value (an update shows only what it sets; "·" = unchanged).
  Selecting does not unfold it. *Expand all* opens every group and unfolds every scenario; *Collapse all* closes every group, scenario and description.
- **Clicking a step** (a row) **or a block's table name** there selects the scenario if needed and focuses that
  table on the canvas: an amber outline on top of the scenario's green ones, and a **spotlight** (the rest of the
  canvas darkens behind it). That spotlight **always dims**, whatever the "dim when you select something on the diagram"
  setting says — the click means "show me this one". It uses the chosen dimming strength, or the default strength when
  dimming is switched off (or set to zero), so it is never invisible. If the table is off-screen, the canvas glides to bring it into view (a smooth 0.4 s pan; instant when *Animations* is off in Settings or the system asks for reduced motion). Clicking the same row
  or table name again removes the focus; it also goes away as soon as the selection changes — **clicking empty canvas**
  (which selects nothing), picking a table on the diagram, or selecting another scenario — and the spotlight goes with it.
- **Double-clicking a step** opens it over the Scenarios panel as **column → value pairs** (✕ or Esc closes):
  table, step, action, name / description and where. NULL values are hidden unless *Show NULL values* is ticked, and
  **Friendly names** shows the column names with spaces instead of underscores and hyphens (`customer_type` →
  `customer type`; the real name stays in the tooltip). That is the same preference the simulation's rows use — one
  setting for the whole app, remembered in this browser, and purely a reading aid: it never changes a name.
  An **update** shows **Before** (the record's replayed state) and **After** side by side, changed columns
  highlighted, and *Changes only* narrows the list to them; a **create** shows only its values; a **delete** shows
  the record it removes.
- Clicking a **group** selects it: the canvas highlights the tables of all its scenarios.
- Scenarios are **edited in the Properties panel**: a selected scenario shows there (number, name, description,
  group — or *New group…* —, transactions, delete), and so does a selected group (title, description, its
  scenarios as chips, delete — which keeps the scenarios, ungrouped). With nothing selected, the Properties panel
  lists the scenarios and has *+ Scenario* and *+ Group*.

### Column names on screen
- Wherever a column name is **shown** (the scenario row preview and step grids, the dummy-data grid, the simulation's rows
  and its "add row" form, index chips), it wraps **at its seams** — after `_ - . / :` and at camelCase humps — and at a space
  when *Friendly names* is on. A word is only broken when that word alone is wider than the line, so `has_sanction_match`
  never reads as `has sanction mat` / `ch`.
- A column name carries **no underline**: the tooltip (its real name, description and allowed values) is enough.

### Top bar at narrow widths
- The top bar is always **one row** and never overlaps itself: every control is fixed-size, so the group holding them may
  not be squeezed below its content; the **design name truncates** instead.
- It gives up the widest things first: the table count and the region count (below 2xl), the mode names — the mode you are
  *in* always keeps its name — and the *Regions* caption (below xl), the inline search (an icon opens it over the bar
  instead), undo / redo and the captions under the panel icons (below lg), and finally File / Edit / View fold into one ☰
  menu (below md). Nothing is reachable only from the bar: the menus carry the same actions, and every icon keeps its
  tooltip and accessible name.
- The Properties panel narrows with the window (320px, 384px from xl) and never takes more than 45% of it.

### Views
- Full / logical view is switched from the **View** menu (there is no toggle button in the top bar).
- **The logical view automatically hides column groups** (columns shown flat, collapse state ignored), exactly like *Hide groups*; the
  *Hide groups* menu item shows as checked and disabled while in logical view. The table view still shows groups.
- **Hide groups** (a remembered view option, also on the home page): the diagram shows every column as if column groups did not
  exist — no group rows, columns in their order, collapse state ignored. (The table view still shows groups.)
- **View menu**: *Full view* (all columns) or *Logical view* (columns with `logicalErd = true`, plus every column that has a
  **mandatory logical property**).
- **Settings → Mandatory logical column properties** (software-wide, like every diagram setting): any of PK, FK, NN, UQ, AI. Default **PK + FK**. A column with a
  checked property is always shown in the logical view, even if its own *Logical* flag is off. Unchecking everything = only flagged columns.
- **SQL import:** a column is logical only when the SQL says `-- @column.logical: true`; if the tag is missing it is *not* logical.
- **All diagram settings are software-wide, stored in the database** (`app_settings`), and apply to **every** diagram, new ones
  included: view mode, grid, line annotations, cardinality markers, attributes, descriptions, hide groups, panels, undo history,
  and the rendering settings (corner radius, line width / color, stub length, label direction, default table color, mandatory
  logical properties). Changing one — on the home page or inside a diagram — is not an edit: it does not mark the design as
  modified, and it is never stored in any design (database row, version or JSON file).
- **Column groups start collapsed whenever a diagram is opened.** Collapsing / unfolding afterwards (chevron, Properties panel,
  *Collapse all groups* / *Unfold all groups* in the View menu) is a session-only view state: it is not saved and not an edit.
- Toggles: grid, line annotations, cardinality markers, **column attributes** (not null, unique, identity, enum, default —
  shown after the data type) and **descriptions** (table, group and column descriptions, shown under the name).

### Settings (modal)
Corner radius, line width, line color, stub length, label direction, default table color, show grid (**off by default**)
/ markers / labels / attributes / descriptions, hide groups, **selection dimming** (on / off, and its strength — 0..50%,
32% by default), the **gap between a region's label and its outline** (0..48px, 14 by default), panels, **animations** (on by default: smooth canvas glides; off = instant),
mandatory logical properties and **undo history** (number of steps, 0 = off,
default 50, max 500). All software-wide (same dialog on the home page and in a diagram), never per design: a setting the user
has already changed is never overwritten by a changed default.

### Keys, indexes and undo
- **Primary key:** flag any number of columns as `PK`; more than one is a **composite primary key**. On the diagram the members are labelled `PK1`, `PK2`, … in column order.
- **Indexes:** the *Indexes* section of a table lists its indexes; each has a name (optional), a **Unique** flag and an ordered
  set of columns. A unique index over several columns is a composite unique constraint. Columns that take part show `IX`
  (index) or `UQ` (unique index) on the diagram; the table view and data dictionary list the index names.
- **Undo / redo:** Edit menu, toolbar buttons, Ctrl/⌘+Z and Ctrl/⌘+Shift+Z (or Ctrl+Y) when no text field / dialog has focus.
  Edits made in quick succession (typing, dragging) form one step. Not part of the history: view settings and which column
  groups are collapsed. Undo is disabled while an old version is open.

### Saving and versions
- **Autosave is a background process that never touches the UI**: the first change starts a short timer (0.3 s, not restarted by
  later changes); **only one save request is in flight at a time**; changes made while it runs are merged and exactly one follow-up
  save sends the **latest state**, so saves cannot overlap or overwrite newer data with older. Failed saves are retried
  (1 s, 3 s, 8 s) and the changes stay marked unsaved. The status text (top right) has a fixed width, so nothing shifts when it changes.
  Hiding the tab flushes a pending save; closing with unsaved changes asks for confirmation.
- Each diagram's **pan / zoom** is remembered in the browser, so a reload never moves the view.
- **Latest change state**: every edit is autosaved (debounced) into the `designs` table (`data` + `updated_at`). These saves are *not* versions.
- **Save version** (menu bar button, File menu): flushes pending edits, then inserts a row into `design_versions` with the next
  number for that design (previous + 1; numbering is per design) and the current datetime. An optional note can be added.
  Each version is a full, immutable snapshot (name, short/long description, diagram data).
- **Version history** (menu bar `vN` button, File menu): lists versions newest first with date/time, note and table count.
  Per version: *Restore* (copies it into the latest state; history is kept, no new version is created) and *SQL* (download).
- **View an old version**: *View* on a history row opens that version in the designer (`/designs/:id?version=N`), loaded from the
  snapshot. It is **read-only**: data edits are blocked, the Properties panel and *Add table* are disabled, saving is refused,
  and the latest state is never touched (pending edits are flushed *before* leaving the latest design). View options (view mode,
  toggles, collapsing groups) still work locally and are not saved. A banner shows the version, date and note; exports and the
  data dictionary reflect that version. Next to the version number (`vN · viewing`) the menu bar shows **Jump to latest (vM)** and
  **Restore this version**.
- The menu bar shows the latest version number and **● modified** when the current state differs from it.

### Data dictionary
- Top menu **Data dictionary** opens a **full-screen** dialog (with a Close button) showing a data dictionary generated from the
  **latest edit state** (always the full design, regardless of the logical view), rendered from Markdown.
- Contents: the title, then on the next line the design **version** and **update date and time** (`**Version:** 8 (edited since)
  · **Updated:** 2026-11-12 11:12`; "not saved yet" before the first saved version; for an old version being viewed, that
  version), descriptions, a summary line (`13 tables · 467 columns · 12 relationships`, no generation date, with an empty line
  before it), then the table of tables (links to each table, grouped by
  table group; no "Overview" heading). Below it, one `## <Group> Tables` heading per table group with the group description
  (`## Ungrouped Tables` for the rest; no group headings when there are no groups), and per table a `### <Table> table` heading
  (the table group is not repeated there) with its description and column tables (`Key | Column | Type | Constraints |
  Description`; constraints include NOT NULL, UNIQUE, IDENTITY, DEFAULT, CHECK, ENUM and REFERENCES with actions). Every column
  group gets a `#### <Group> columns` sub-heading + table, then indexes, and finally a relationships table.
- **Export PDF** opens the browser's print dialog for the document (choose *Save as PDF* as the destination).
- **Copy Markdown** copies the whole document. Selecting part of the preview and copying (Ctrl/Cmd+C) puts **Markdown**, not
  plain text, on the clipboard: whole blocks give their exact source, selected table rows give the header + those rows, and a
  snippet inside a cell or paragraph keeps its inline formatting (code, bold, links). Ctrl/Cmd+A selects just the document.

### Export / import
- **Export SQL** (File → Export SQL…) – `CREATE TABLE` (composite primary keys as one `PRIMARY KEY (a, b)` constraint),
  `CREATE [UNIQUE] INDEX` and `ALTER TABLE … FOREIGN KEY`. The dialog has a **database** selector — ANSI SQL, Oracle, PostgreSQL,
  MySQL (quoting, identity / auto-increment syntax, type names, Oracle FK limits) — and checkboxes for what to include: indexes,
  foreign keys, enum values (real SQL: MySQL `ENUM`, otherwise `CHECK … IN`), design name & description, table descriptions,
  column descriptions (on the column's line), table descriptions (after the table line), table colors, column groups and table groups (two separate options; a table group is a header followed by its tables, groupless tables last), logical-view flags, relationship annotations, and optionally real
  database comments (`COMMENT ON …` / MySQL `COMMENT`). Design information is written as readable comments (see
  `SQL_COMMENT_PROTOCOL.md`); with all of it off the script is plain SQL without comments. On first open indexes, foreign
  keys, enum values, table / column descriptions, groups and relationship annotations are on; the **default / all / none**
  links next to *Design information* reset the choices. The choices are remembered in the browser.
- **Import SQL** – parses `CREATE TABLE` / `ALTER TABLE ADD FOREIGN KEY` / `COMMENT ON`. If the SQL contains the designer's
  comment tags, groups/descriptions/colors are restored; plain SQL also works. Tables are auto-laid out.
- **Export / import JSON** – full fidelity: table positions and sizes, groups, **background regions**, relationships including
  annotation, `bend`, and the computed route (side + corner points). Diagram settings are **not** included (they are
  application-wide); a `settings` block in an older file is ignored.
- **SVG** also contains the background regions, drawn behind the tables in their finished solid colours (plain hex, so no
  importer has to honour an opacity attribute, and the file matches the canvas exactly). SQL and draw.io carry no regions.

## Non-functional
- Atomic design component structure, `src/app` as the Next.js app dir.
- No external diagram library: a custom SVG/DOM canvas keeps full control over grid snapping and routing.
- Documentation (this folder) is kept current with the code.

## Known limitations / possible next steps
- Undo / redo is per editor session (the history is dropped when a design is opened); view state (grid, view mode, collapsed
  groups) is not part of it.
- Composite foreign keys are modelled as one relationship per column pair (exported as separate constraints).
- Table-level `CHECK` constraints are ignored on import. Composite `UNIQUE` constraints and `CREATE [UNIQUE] INDEX` are imported as indexes.
- Connections are created through the column's *References* dropdown (not by dragging between columns).
- Background regions are not exported to SQL or draw.io, and a region's corners cannot be edited numerically (only by dragging).
- Routing is a 3-segment orthogonal route; it does not avoid other tables.
