# JSON protocol (v1)

This is the full-fidelity file format of **DB Designer** (File → *Export as JSON* / *Import SQL / JSON*). It is written so that a
person **or an AI** can (1) understand what a database design is *for* and (2) edit it safely and hand it back.

It is the richest format: it keeps everything — structure, documentation, diagram layout, and line details. The SQL export
(see [`SQL_COMMENT_PROTOCOL.md`](SQL_COMMENT_PROTOCOL.md)) keeps structure and documentation but **not** layout.

---

## 0. If you are an AI asked to edit a design — read this first

1. **Return the complete JSON document**, valid JSON (no comments, no trailing commas), unless told otherwise.
2. **Never change existing `id` values.** Everything is connected by ids. Renaming a table or column means changing `name`, not `id`.
3. **New things need new, unique ids** — any string, by convention `tbl_…`, `col_…`, `grp_…` (column group), `tg_…` (table group), `rel_…`, `row_…` (dummy row), `scn_…` (scenario), `sgr_…` (scenario group) (e.g. `col_orders_status`).
4. **A foreign key is a relationship, not a column flag.** There is no `foreignKey` property. A column *is* a foreign key when a
   `relationships[]` entry has it as `fromColumnId`. To add or remove a foreign key, add or remove that entry.
5. **Keep references valid.** The importer does **not** reject a broken reference; it silently drops it from the diagram and the SQL.
   When you delete a table or column, also delete every relationship that mentions it.
6. **Document what you add.** Give every new table a `shortDescription` (one line) and a `description` (the details), and every column a meaningful `description` (this is what people and the data dictionary read).
   If the purpose of the design changes, update `design.longDescription`.
7. **Leave computed fields out** (`tables[].height`, `relationships[].route`) — they are ignored on import and recomputed.
8. **Place new tables on free space** on the 10 px grid (see [§7](#7-diagram-layout)).
9. Before answering, run the **checklist in [§9](#9-validation-checklist)**.

---

## 1. What a design is (the model in plain words)

A **design** is one database schema drawn as an ER diagram:

- **Tables** have columns. Columns can be organised into **column groups** (collapsible sections *inside* one table, e.g. "Audit"), or sit directly in the table.
- **Tables can themselves be clustered** into **table groups** (named "subject areas", e.g. "Customers", "Sales"). A table belongs to at most one.
- **Relationships** are foreign keys: a *child* column (`from`) references a *parent* column (`to`).
- Tables can carry hand-written **dummy rows** (sample data). Each row is a numbered step of a **transaction**
  (`txNo`, then `subTxNo` for the order inside it) and can say what it does (`name`, `description`).
- **Scenarios** are numbered stories made of transactions (a list of `txNo`s): replaying their dummy rows in order shows
  what the system writes, table by table. Scenarios are arranged in an ordered tree, `scenarioItems`, with **scenario
  groups** (a title and a description) that work like column groups: a group holds an ordered list of scenarios and
  sub-groups, and a scenario is in one place only.
- Everything carries **documentation**: the design, every table group, table, column group, column, scenario and scenario group has a `description`.
- The JSON also stores **how it is drawn**: table positions, widths, colours, line shape and label positions.

### How to read a design to understand its purpose

Read in this order — the documentation fields are where the intent lives:

1. `design.name`, `design.shortDescription`, `design.longDescription` — what system this is and why it exists.
2. `tableGroups[]` (`name`, `description`) — the business areas; `tables[].groupId` says which table belongs to which.
3. `tables[]` — `name` + `shortDescription` + `description` (detailed), then the `items` (columns). Column `description`, `enumValues` (the allowed vocabulary), `defaultValue` and `check` explain rules.
4. `relationships[]` — how the tables connect; `label` is a human phrase for the link (e.g. `"places"`: a user *places* orders). Direction: `from` (child, holds the FK) → `to` (parent).
5. `scenarioItems[]` and `scenarios[]` — the business stories, grouped and ordered by `scenarioItems`; follow a scenario's `transactionNos` into the tables' `dummyRows` (sorted by `txNo`, then `subTxNo`) to see each step.

`regions[]` is deliberately not in that list: it is drawing, not model — see [§3.5.2](#352-regions--background-regions-the-polygon-layer).

Order of `items` is the intended column order. Primary keys (`primaryKey: true`) identify rows; `unique`, `notNull`, `autoIncrement` (identity) describe constraints.

---

## 2. File structure

```
{
  "format": "dbdesigner",          // REQUIRED. Must be exactly this, or the import is rejected.
  "version": 1,                    // informational (not checked on import)
  "design":   { name, shortDescription, longDescription },
  "tableGroups":   [ ... ],        // optional (default: none)
  "regions":       [ ... ],        // optional (default: none) — drawing only: coloured polygons, no meaning
  "tables":        [ ... ],        // optional (default: none)
  "relationships": [ ... ],        // optional (default: none)
  "scenarios":     [ ... ],        // optional (default: none)
  "scenarioItems": [ ... ]         // optional: the scenarios' order and groups (default: every scenario, by number)
}
```

Unknown top-level keys are ignored. The importer is forgiving: missing fields get the defaults below. It is **not** a validator —
see [§9](#9-validation-checklist).

---

## 3. Field reference

Types: `string`, `number`, `boolean`, `null`. "Default" is what the importer uses when the key is missing.

### 3.1 `design`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `name` | string | – (a new design becomes "Imported design") | Design name |
| `shortDescription` | string | `""` | One line: what is this schema for? |
| `longDescription` | string | `""` | Purpose, scope, conventions. Newlines allowed (`\n`) |

### 3.2 `tableGroups[]` — named sets of tables

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | string | random | **Unique.** Referenced by `tables[].groupId` |
| `name` | string | `"group"` | Group name. Keep names unique (case-insensitive) — SQL refers to groups by name |
| `description` | string | `""` | What the tables in this group have in common |

### 3.3 `tables[]`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | string | random | **Unique.** Referenced by relationships. **Always provide it** |
| `name` | string | `"new_table"` | SQL table name. Unique in the design |
| `shortDescription` | string | `""` | One line: what the table stores. The **only** table description the diagram shows |
| `description` | string | `""` | The detailed description (rules, lifecycle, sources). Shown in the table view (with the short one), the data dictionary and the SQL export. Files from before `shortDescription` existed keep their text here |
| `color` | string `#rrggbb` | `"#3b82f6"` | Header colour (the body gets a light tint of it) |
| `groupId` | string \| null | `null` | `id` of a table group. A value that matches no group is reset to `null` |
| `x`, `y` | number | `0` | Top-left corner on the canvas, px. **Snapped to the 10 px grid on import** |
| `width` | number | `240` | Used **only if `autoWidth` is `false`**. Snapped to 10, minimum 160 |
| `autoWidth` | boolean | `true` | `true`: width follows the content. `false`: use `width` |
| `items` | array | `[]` | **Ordered** list of columns and column groups (see below) |
| `indexes` | array | `[]` | Secondary indexes / composite unique constraints (see *Indexes* below) |
| `dummyRows` | array | `[]` | Hand-written sample rows (see *Dummy data* below) |
| `height` | number | – | *Export only; ignored on import.* Computed from the content |

**Indexes.** Each entry of `indexes[]` is `{ "id": "idx_…", "name": "", "columnIds": ["col_a", "col_b"], "unique": false }`.
`columnIds` is the **ordered** list of columns (ids of columns of the same table; at least one). `unique: true` means the
*combination* of the columns must be unique (a composite unique constraint). An empty `name` is generated on export
(`idx_<table>_<columns>` / `uq_<table>_<columns>`). Ids must be unique like all other ids. Entries without valid columns are
dropped on import; unknown column ids are removed from `columnIds`. **Composite primary key:** there is no separate object —
set `primaryKey: true` (and `notNull: true`) on every key column; their order in `items` is the key order.

**Dummy data.** Each entry of `dummyRows[]` is
`{ "id": "row_…", "txNo": 3, "subTxNo": 1, "name": "Open account", "description": "…", "action": "create", "where": "", "values": { "<columnId>": "42" } }`.
`name` and `description` are optional strings (default `""`): what the step is, shown in the Scenarios panel.
`action` is what the step does to the table: `"create"` (insert a row; the default, also for unknown values),
`"update"` or `"delete"`. `where` (string, default `""`) is for update / delete: **which row(s)**, as an SQL condition
without the `WHERE` keyword, e.g. `id = 100`. Terms `column = value` joined by `AND` are understood: the tool replays
the table's earlier rows (in step order) to show a record's state *before* an update or delete; without a usable `where`,
the primary-key values of the row identify it. **An update row's `values` hold only the columns it sets** (a missing key
= unchanged, not NULL); a delete row's `values` may stay empty.
`txNo` (transaction no) and `subTxNo` (sub-transaction no) are whole numbers ≥ 0 or `null`, **chosen by the author**: every
new piece of work gets the next transaction no; rows written together in one ACID transaction share the `txNo` and get
increasing `subTxNo`s (the step order). A `(txNo, subTxNo)` pair should be used by one row in the whole design. `values`
holds the cell text per column id; a missing key = `NULL` (for a create). Values of unknown columns are dropped on import.

`items[]` mixes two kinds of entries, told apart by `kind`:

#### Column — `"kind": "column"`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `kind` | `"column"` | – | Anything that is not `"group"` is treated as a column |
| `id` | string | random | **Unique.** Referenced by relationships. **Always provide it** |
| `name` | string | `"column"` | SQL column name. Unique within the table |
| `dataType` | string | `"VARCHAR(255)"` | Full type text, ANSI-style: `INTEGER`, `BIGINT`, `VARCHAR(255)`, `DECIMAL(10, 2)`, `TIMESTAMP`, `BOOLEAN`, `TEXT`, `DATE`, `UUID`… |
| `primaryKey` | boolean | `false` | Part of the primary key. Several `true` columns form a composite key. **Also set `notNull: true`** |
| `notNull` | boolean | `false` | `NOT NULL` |
| `unique` | boolean | `false` | `UNIQUE` (single-column) |
| `autoIncrement` | boolean | `false` | Identity column (`GENERATED BY DEFAULT AS IDENTITY`) |
| `defaultValue` | string | `""` | A **SQL expression**, written as it would appear after `DEFAULT`: `0`, `'new'`, `CURRENT_TIMESTAMP`. Empty = none |
| `check` | string | `""` | The **condition only**, without `CHECK ( )`: `quantity > 0`. Empty = none |
| `description` | string | `""` | What the column means / how it is used |
| `enumValues` | string | `""` | Comma-separated allowed values: `"new, paid, shipped"`. Shown as an enum. Exported to SQL as a real constraint: MySQL `ENUM(...)`, otherwise `CHECK (col IN (...))` |
| `logicalErd` | boolean | **`true`** | Show this column in the *logical* view. (Note: the default is `true` here, whereas the SQL importer defaults to *not* logical) |

#### Column group — `"kind": "group"`

A collapsible section of columns inside one table. Groups **can be nested**: a group's `items` may hold other groups.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `kind` | `"group"` | – | **Required** for a group |
| `id` | string | random | **Unique** |
| `name` | string | `"group"` | Section title |
| `description` | string | `""` | What the columns in the section have in common |
| `collapsed` | boolean | `false` | View state. The editor reopens every diagram with groups collapsed, so this is effectively ignored |
| `items` | array | `[]` | **Ordered** list of the group's columns and sub-groups (column objects as above, and group objects like this one). Files from older versions call it `columns` (columns only); it is read into `items` |

### 3.4 `relationships[]` — foreign keys

One entry = one **column pair**. A composite foreign key is several entries (they are exported as separate constraints).

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | string | random | **Unique** |
| `fromTableId` | string | **required** | The **child** table (holds the foreign key) |
| `fromColumnId` | string | **required** | The foreign-key column (inside `fromTableId`) |
| `toTableId` | string | **required** | The **parent** (referenced) table. May equal `fromTableId` (self reference) |
| `toColumnId` | string | **required** | The referenced column (inside `toTableId`). Should be a primary key or `unique` |
| `onDelete` | enum | `"NO ACTION"` | `NO ACTION`, `CASCADE`, `SET NULL`, `SET DEFAULT`, `RESTRICT` |
| `onUpdate` | enum | `"NO ACTION"` | same values |
| `label` | string | `""` | Text drawn on the line, e.g. `"places"`. Free text (convention: a verb phrase read from parent to child) |
| `bend` | integer | `0` | Moves the line's middle run sideways, in grid cells (10 px each). Pure layout |
| `labelPos` | object \| null | `null` | `null` = automatic. Otherwise `{ "from": "start" \| "end", "distance": <px> }`: the label's centre sits `distance` px along the line from its start (the foreign-key table) or end (the referenced table). Pure layout. Invalid values become `null` |
| `route` | object | – | *Export only; ignored on import.* `{fromSide, toSide, points[]}`: the computed orthogonal path (with the application's current settings) |

### 3.5 `scenarios[]` — stories made of transactions

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | string | random | Unique |
| `number` | integer | position | **Unique** among the scenarios |
| `name` | string | `""` | Short title |
| `description` | string | `""` | What happens in the scenario |
| `transactionNos` | integer[] | `[]` | The `txNo`s (of `dummyRows`) in the scenario; sorted, duplicates removed on import |

A scenario does not say where it is shown: its group and position are given by `scenarioItems`.

### 3.5.1 `scenarioItems[]` — the scenario tree (order and groups)

An ordered list, shown top to bottom in the Scenarios panel, exactly like a table's `items`: each entry is a scenario
reference or a scenario group, and a group has its own ordered `items` (groups nest to any depth; a group can hold
scenarios and sub-groups, mixed in any order).

Scenario reference:

| Field | Type | Meaning |
|---|---|---|
| `kind` | `"scenario"` | |
| `id` | string | A `scenarios[].id`. Each scenario is referenced **once**: a reference to an unknown scenario, or a second one, is dropped on import |

Scenario group:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `kind` | `"group"` | | |
| `id` | string | random | Unique (a repeated id gets a new one on import) |
| `name` | string | `""` | The group's title |
| `description` | string | `""` | What its scenarios have in common |
| `items` | array | `[]` | Its scenario references and sub-groups, in order |

A scenario missing from `scenarioItems` is added at the end of the top level on import (by number), so a file without
`scenarioItems` shows every scenario, ungrouped, by number. Selecting a group covers its sub-groups' scenarios too.

*Older files* had a flat `scenarioGroups[]` (`id`, `name`, `description`, optional `parentId`) and a `groupId` on each
scenario. They are still read: converted into the tree (in each group its sub-groups, then its scenarios by number;
a dangling link or a cycle puts the group / scenario at the top level).

### 3.5.2 `regions[]` — background regions (the polygon layer)

**Regions are not a functional part of a design.** The array is stored and drawn, and that is all: an irregular polygon
behind the tables, with a title, a description and a colour, marking an area of the diagram ("Billing", "Read model", …).

Nothing is derived from a region and nothing depends on one. It is **not** a grouping: the tables that happen to sit inside
it are not members of it, and none of them changes in any way (`tableGroups` is the real thing). It plays no part in SQL,
in relationships, in the data dictionary or in validating anything else, and removing the whole array leaves a design that
behaves exactly the same — only the picture loses its backdrop. A tool that does not care about the drawing can carry
`regions` through untouched, or leave it out.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | string | random | Unique (a repeated id gets a new one on import) |
| `label` | string | `""` | Short title drawn in the middle of the region |
| `description` | string | `""` | Free text about the region |
| `showDescription` | boolean | `false` | Draw the description under the label. The two then sit in a **box** on the region; without it the label floats on its own. The region's own choice — the diagram-wide *Show descriptions* setting is about tables and columns |
| `points` | `[{x,y}, …]` | — | **REQUIRED.** The corners in drawing order, in diagram coordinates. The polygon **closes itself**: do not repeat the first corner at the end. At least 3 corners after snapping, or the region is dropped on import |
| `color` | string | `"#8b5cf6"` | `#rgb` / `#rrggbb`. The **one** colour of the shape: body and border are both drawn in it |
| `fillOpacity` | number | `0.14` | Strength of the body, 0..1 (clamped): how much of `color` it shows |
| `strokeOpacity` | number | `0.7` | Strength of the border, 0..1 (clamped) |
| `strokeWidth` | number | `2` | Border width in diagram px, 0..20 (0 = no border) |
| `labelPos` | object \| null | `null` | Where the label sits. `{"side":"outside","distance":N}` = N px along the outline from the first corner (it wraps), held clear of the edge, never on it. `{"side":"inside","dx":X,"dy":Y}` = anywhere inside, as an offset from the region's middle (so it travels with the region), held off the border by the same clearance an outside label gets. `null` = in the middle. Anything else becomes `null`; an older `{"side":"inside","distance":N}` is read as the offset to that spot on the outline |

A region is drawn **see-through** while the diagram's grid is shown or while the region layer is being worked on, and
**solid** (its colour mixed into the background) otherwise — which is also how the SVG export draws it.

Corners are snapped to the 40px placement grid on import, and corners that land on the same square as their neighbour (or on
the first corner, i.e. a shape that was closed by hand) are dropped — which is why a hand-closed quadrilateral arrives with 4 corners, not 5.

### 3.6 No `settings`

A design file carries **no diagram settings**. Line style, colours, label direction, the view toggles and the
*mandatory logical column properties* (`pk`/`fk`/… always shown in the logical view) are **application-wide**: one set for
the whole app, stored in the application and never in a design or its JSON. A design looks the same as every other design
on the same installation. A `settings` block in a file from an older version is ignored on import; don't write one.

---

## 4. Rules that make a design correct

These are the invariants the tool relies on (checked by `validateDesignData` in `src/lib/jsonValidate.ts`).

- **Ids are unique** across tables, column groups, columns, table groups, regions, relationships, indexes, dummy rows, scenarios and scenario groups (use one namespace — don't reuse an id for anything).
- **Every relationship resolves:** `fromTableId` is a table, `fromColumnId` is a column *of that table* (in the table's `items` or, at any depth, a group's `items`); likewise for `toTableId` / `toColumnId`. Otherwise the relationship is silently ignored.
- **Table names are unique; column names are unique within their table; table-group names are unique** (case-insensitive). SQL identifiers: letters, digits, underscore, not starting with a digit.
- **`tables[].groupId` is `null` or the `id` of an existing table group.**
- **A referenced column (`toColumnId`) should be a primary key or `unique`** — otherwise the exported `FOREIGN KEY` is invalid SQL.
- **Primary-key columns should have `notNull: true`.**
- A column should be the foreign key of **at most one** relationship.
- Column groups hold columns only (no nesting). A column lives either at the top level of `items` or inside exactly one group.
- **Scenario numbers are unique.** Every scenario is referenced exactly once in `scenarioItems`, and every reference there names an existing scenario.
- A `(txNo, subTxNo)` pair is used by **at most one dummy row** in the whole design, and every dummy row has both numbers.
- **A region has at least 3 corners** that do not all fall on one square of the placement grid, and some area (corners all on one line leave only a border).

---

## 5. What the importer does with your file

- `format` ≠ `"dbdesigner"` → rejected ("Not a DB Designer JSON file"). Everything else is accepted.
- **Missing fields get defaults** (tables above). Missing `items` = a table with no columns.
- `x`, `y`, `width` are snapped to the 10 px grid; `width` has a minimum of 160.
- A `groupId` that matches no table group becomes `null`; in `scenarioItems`, references to unknown or already listed scenarios are dropped and unlisted scenarios are added at the end. An invalid `labelPos` becomes `null`. `logicalMandatory` is cleaned.
- `regions[]` is only checked for being drawable: corners snapped, repeated corners dropped, a shape left with fewer than
  3 corners dropped, colours and strengths repaired. Nothing else looks at it.
- Scenario `transactionNos` are sorted and de-duplicated; a scenario-group `id` used twice (or equal to a scenario's id) gets a new id.
- **Not repaired:** duplicate ids, relationships pointing at missing tables/columns, duplicate names. They are kept in the data and
  cause silent loss or odd behaviour. This is why [§9](#9-validation-checklist) exists.
- `height` and `route` are dropped (recomputed, never stored). Other unknown keys on objects are carried along but meaningless — don't add any.
- **Import in the editor replaces the current design's content** (tables, relationships, groups, scenarios, scenario groups, and the name / descriptions if the file has them). It keeps the design's identity and its **version history**, and the change becomes the new "latest state"; use *Save version* to snapshot it.
- Importing from the home page creates a **new design**.

---

## 6. Editing recipes

Each recipe lists *every* place that must change.

| Task | What to change |
|---|---|
| **Add a table** | Append to `tables[]`: new `id`, `name`, `description`, `color`, `groupId`, free `x`/`y`, and `items` with at least a primary-key column (`primaryKey: true`, `notNull: true`; usually `autoIncrement: true` for integer ids). Optionally set `groupId` to a table group |
| **Add a column** | Append a column object to the table's `items` (or into a group's `columns`). New `id`, `name`, `dataType`, `description`. Nothing else references it yet |
| **Add a foreign key** | Add a column (e.g. `customer_id`, same `dataType` as the referenced column) **and** a `relationships[]` entry: `fromTableId`/`fromColumnId` = the new column, `toTableId`/`toColumnId` = the referenced PK/unique column. Set `onDelete`, optionally `label`. Usually also `notNull: true` if the reference is mandatory |
| **Make an existing column a foreign key** | Only add the relationship entry |
| **Remove a foreign key** | Delete the relationship entry (the column stays) |
| **Rename a table / column** | Change `name` only. Ids stay, so relationships keep working |
| **Delete a column** | Remove it from the `items` that hold it (the table's or a group's), **delete every relationship** whose `fromColumnId` or `toColumnId` is its id, and remove its id from every `indexes[].columnIds` (delete indexes left empty) |
| **Delete a table** | Remove it from `tables[]` **and delete every relationship** whose `fromTableId` or `toTableId` is its id |
| **Change a data type** | Change `dataType`. If it is a key, change the type of the columns it is related to as well |
| **Reorder columns** | Reorder the entries of `items` (the table's, or a group's) |
| **Put columns in a group** | Add `{ "kind": "group", "id": …, "name": …, "description": …, "collapsed": false, "items": [ … ] }` to the table's `items` (or to a group's `items`, for a sub-group) and **move** (not copy) the column objects into its `items` |
| **Move a column out of a group** | Remove it from the group's `items`, add it to the table's `items` (or another group's) at the wanted position |
| **Add a table group** | Append to `tableGroups[]` (`id`, `name`, `description`), then set `groupId` on the tables that belong |
| **Delete a table group** | Remove it from `tableGroups[]` and set `groupId` to `null` on its tables |
| **Add a dummy row (a step)** | Append to the table's `dummyRows`: new `id`, `txNo` (a new transaction gets the next free number), `subTxNo` (next step of that transaction), `name`, `description`, `action`, and `values` keyed by column id |
| **Record an update / delete of an existing row** | A dummy row with `action: "update"` (or `"delete"`), `where` naming the row (`id = 100`), and for an update only the changed columns in `values`. Give it a later `txNo` / `subTxNo` than the row that created the record |
| **Add a scenario** | Append to `scenarios[]`: new `id`, the next unused `number`, `name`, `description`, `transactionNos` (the `txNo`s of its dummy rows); then add `{ "kind": "scenario", "id": … }` to `scenarioItems` (or to a group's `items`) where it should be shown |
| **Add a region** | Append to `regions[]` with `points` (3+ corners, first one *not* repeated), a `label` and a `color`; the body / border translucency defaults are usually right |
| **Add a scenario group** | Add `{ "kind": "group", "id": …, "name": …, "description": …, "items": [ … ] }` to `scenarioItems` (or to a group's `items`, for a sub-group) and **move** (not copy) the scenario references into its `items` |
| **Move a scenario or group** | Remove its entry from its list and insert it into another list (top level or a group's `items`) at the wanted position; a group never into itself or one of its sub-groups |
| **Delete a scenario group** | Replace it, in its list, by its `items` (its scenarios and sub-groups are kept, in its place) |
| **Mark a column for the logical view** | `logicalErd: true` (PK/FK columns are shown anyway, per the application's *mandatory logical column properties* setting) |
| **Constrain values** | `enumValues` for the vocabulary, plus `check` (e.g. `status IN ('new', 'paid')`) if SQL must enforce it |
| **Document it** | Fill `description` fields; update `design.shortDescription` / `longDescription` when the purpose changes |

---

## 7. Diagram layout

Layout never changes the meaning of the schema, but a good layout makes the design readable.

- Everything snaps to a **10 px grid**. Use multiples of 10 for `x`, `y`, `width`.
- A table is `40` px of header plus its rows. A one-line column row is `30` px; rows grow in steps of 10 px when they have stacked key lines
  (PK / FK / UQ NN), a wrapped description or enum values; a column group header is `30`+ px. Auto-width tables are typically 200–600 px wide (minimum 160).
- **Leave free space.** Place new tables so their rectangle does not overlap another: keep about **80–120 px between tables**. Lines are always
  horizontal/vertical with rounded corners and attach to a table's left or right side; they need **at least 20 px** between two side-by-side tables for the
  straight "Z" route (otherwise they loop around the right edges).
- Put related tables (and tables of the same table group) near each other; parents usually to the left of their children.
- Do **not** compute `route`, `height`, or label positions yourself; leave `bend: 0` and `labelPos: null` unless asked.

---

## 8. Mapping to SQL (for context)

| JSON | SQL export |
|---|---|
| `tables[]`, `items` order | `CREATE TABLE`, column order |
| `dataType`, `notNull`, `unique`, `defaultValue`, `check`, `autoIncrement`, `primaryKey` | column definition / `PRIMARY KEY` / `GENERATED BY DEFAULT AS IDENTITY` |
| `relationships[]` | `ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY … REFERENCES … ON DELETE … ON UPDATE …` (one per column pair) |
| descriptions, column groups, table groups, `enumValues`, `logicalErd`, relationship `label`, colours | comments: plain `--` text, `-- @group`, `-- @logical` etc. ([protocol](SQL_COMMENT_PROTOCOL.md)); `enumValues` become an `ENUM` / `CHECK ... IN` |
| `x`, `y`, `width`, `autoWidth`, `bend`, `labelPos` | **not in SQL** (JSON only) |
| `regions[]` | **nothing** — regions are drawing, not schema; no SQL export carries them |

---

## 9. Validation checklist

Run through this before returning an edited file. (The same rules are implemented in `validateDesignData`, `src/lib/jsonValidate.ts`.)

- [ ] It is valid JSON and `"format": "dbdesigner"` is present.
- [ ] No `id` appears twice anywhere in the file.
- [ ] No existing `id` was changed; every new object has a new unique `id`.
- [ ] Every relationship's four ids (`fromTableId`, `fromColumnId`, `toTableId`, `toColumnId`) exist, and each column is inside the table named next to it.
- [ ] Every deleted table/column also had its relationships deleted.
- [ ] Every referenced column (`toColumnId`) is `primaryKey` or `unique`.
- [ ] Primary-key columns have `notNull: true`.
- [ ] A foreign-key column's `dataType` matches the column it references.
- [ ] Table names unique; column names unique per table; table-group names unique.
- [ ] Every table `groupId` is `null` or an existing table group id; every scenario appears exactly once in `scenarioItems`.
- [ ] Scenario numbers are unique; every dummy row has a `txNo` and `subTxNo`, and no pair is used twice.
- [ ] Every `update` / `delete` dummy row has a `where` (`column = value` terms joined by `AND`); an update's `values` hold only the changed columns.
- [ ] Every new table/column has a `description`; `design.longDescription` still describes the purpose.
- [ ] New tables do not overlap others; coordinates are multiples of 10.
- [ ] `kind` is `"column"` or `"group"` on every `items[]` entry; groups contain only columns.

Common mistakes: reusing an id; adding a column named `…_id` but forgetting the relationship (it is then *not* a foreign key);
deleting a table but leaving its relationships; putting a column both at the top level and in a group; writing `check` as
`CHECK (x > 0)` instead of `x > 0`; leaving `route`/`height` stale (harmless, but pointless).

---

## 10. Complete example

A small web shop. This block is **parsed and validated by the test suite** (`src/lib/jsonProtocol.test.ts`), so it stays correct.

```json
{
  "format": "dbdesigner",
  "version": 1,
  "design": {
    "name": "Webshop",
    "shortDescription": "Customers, their orders and order lines.",
    "longDescription": "Schema of a small online shop.\nOrders are placed by registered users; each order has one or more lines."
  },
  "tableGroups": [
    { "id": "tg_customers", "name": "Customers", "description": "Who buys from us." },
    { "id": "tg_sales", "name": "Sales", "description": "Orders and what they contain." }
  ],
  "tables": [
    {
      "id": "tbl_users",
      "name": "users",
      "shortDescription": "Registered customers.",
      "description": "One row per person who signed up; deleted accounts are anonymised, never removed.",
      "color": "#ef4444",
      "groupId": "tg_customers",
      "x": 60,
      "y": 60,
      "width": 240,
      "autoWidth": true,
      "items": [
        {
          "kind": "column", "id": "col_users_id", "name": "id", "dataType": "INTEGER",
          "primaryKey": true, "notNull": true, "unique": false, "autoIncrement": true,
          "defaultValue": "", "check": "", "description": "Surrogate key.", "enumValues": "", "logicalErd": true
        },
        {
          "kind": "group", "id": "grp_users_contact", "name": "Contact",
          "description": "How to reach the customer.", "collapsed": false,
          "columns": [
            {
              "kind": "column", "id": "col_users_email", "name": "email", "dataType": "VARCHAR(255)",
              "primaryKey": false, "notNull": true, "unique": true, "autoIncrement": false,
              "defaultValue": "", "check": "", "description": "Login e-mail; must be unique.", "enumValues": "", "logicalErd": true
            },
            {
              "kind": "column", "id": "col_users_phone", "name": "phone", "dataType": "VARCHAR(30)",
              "primaryKey": false, "notNull": false, "unique": false, "autoIncrement": false,
              "defaultValue": "", "check": "", "description": "Optional phone number.", "enumValues": "", "logicalErd": false
            }
          ]
        },
        {
          "kind": "column", "id": "col_users_created", "name": "created_at", "dataType": "TIMESTAMP",
          "primaryKey": false, "notNull": true, "unique": false, "autoIncrement": false,
          "defaultValue": "CURRENT_TIMESTAMP", "check": "", "description": "When the account was created.", "enumValues": "", "logicalErd": false
        }
      ],
      "dummyRows": [
        {
          "id": "row_users_1", "txNo": 1, "subTxNo": 1, "name": "Sign up", "description": "A visitor creates an account.", "action": "create", "where": "",
          "values": { "col_users_id": "1", "col_users_email": "ann@example.com", "col_users_created": "2026-01-05 10:00" }
        }
      ]
    },
    {
      "id": "tbl_orders",
      "name": "orders",
      "description": "One purchase by a customer.",
      "color": "#3b82f6",
      "groupId": "tg_sales",
      "x": 420,
      "y": 60,
      "width": 240,
      "autoWidth": true,
      "items": [
        {
          "kind": "column", "id": "col_orders_id", "name": "id", "dataType": "INTEGER",
          "primaryKey": true, "notNull": true, "unique": false, "autoIncrement": true,
          "defaultValue": "", "check": "", "description": "Order number.", "enumValues": "", "logicalErd": true
        },
        {
          "kind": "column", "id": "col_orders_user", "name": "user_id", "dataType": "INTEGER",
          "primaryKey": false, "notNull": true, "unique": false, "autoIncrement": false,
          "defaultValue": "", "check": "", "description": "The customer who placed the order.", "enumValues": "", "logicalErd": true
        },
        {
          "kind": "column", "id": "col_orders_status", "name": "status", "dataType": "VARCHAR(20)",
          "primaryKey": false, "notNull": true, "unique": false, "autoIncrement": false,
          "defaultValue": "'new'", "check": "status IN ('new', 'paid', 'shipped')", "description": "Where the order is in its life cycle.",
          "enumValues": "new, paid, shipped", "logicalErd": true
        }
      ],
      "dummyRows": [
        {
          "id": "row_orders_1", "txNo": 2, "subTxNo": 1, "name": "Place order", "description": "", "action": "create", "where": "",
          "values": { "col_orders_id": "100", "col_orders_user": "1", "col_orders_status": "new" }
        },
        {
          "id": "row_orders_2", "txNo": 3, "subTxNo": 1, "name": "Pay", "description": "The status moves to paid.",
          "action": "update", "where": "id = 100", "values": { "col_orders_status": "paid" }
        }
      ]
    },
    {
      "id": "tbl_items",
      "name": "order_items",
      "description": "One product line of an order.",
      "color": "#10b981",
      "groupId": "tg_sales",
      "x": 780,
      "y": 60,
      "width": 240,
      "autoWidth": true,
      "items": [
        {
          "kind": "column", "id": "col_items_id", "name": "id", "dataType": "INTEGER",
          "primaryKey": true, "notNull": true, "unique": false, "autoIncrement": true,
          "defaultValue": "", "check": "", "description": "", "enumValues": "", "logicalErd": true
        },
        {
          "kind": "column", "id": "col_items_order", "name": "order_id", "dataType": "INTEGER",
          "primaryKey": false, "notNull": true, "unique": false, "autoIncrement": false,
          "defaultValue": "", "check": "", "description": "The order this line belongs to.", "enumValues": "", "logicalErd": true
        },
        {
          "kind": "column", "id": "col_items_qty", "name": "quantity", "dataType": "INTEGER",
          "primaryKey": false, "notNull": true, "unique": false, "autoIncrement": false,
          "defaultValue": "1", "check": "quantity > 0", "description": "Units ordered.", "enumValues": "", "logicalErd": true
        }
      ],
      "dummyRows": [
        {
          "id": "row_items_1", "txNo": 2, "subTxNo": 2, "name": "Add the line", "description": "Two units, in the same transaction as the order.", "action": "create", "where": "",
          "values": { "col_items_id": "1000", "col_items_order": "100", "col_items_qty": "2" }
        }
      ]
    }
  ],
  "relationships": [
    {
      "id": "rel_orders_user", "fromTableId": "tbl_orders", "fromColumnId": "col_orders_user",
      "toTableId": "tbl_users", "toColumnId": "col_users_id",
      "onDelete": "CASCADE", "onUpdate": "NO ACTION", "label": "places", "bend": 0, "labelPos": null
    },
    {
      "id": "rel_items_order", "fromTableId": "tbl_items", "fromColumnId": "col_items_order",
      "toTableId": "tbl_orders", "toColumnId": "col_orders_id",
      "onDelete": "CASCADE", "onUpdate": "NO ACTION", "label": "contains", "bend": 0, "labelPos": null
    }
  ],
  "scenarios": [
    {
      "id": "scn_first_order", "number": 1, "name": "New customer buys",
      "description": "Ann signs up, orders two units and pays.", "transactionNos": [1, 2, 3]
    }
  ],
  "scenarioItems": [
    {
      "kind": "group", "id": "sgr_buying", "name": "Buying", "description": "From sign-up to payment.",
      "items": [{ "kind": "scenario", "id": "scn_first_order" }]
    }
  ]
}
```

Reading it: *users* (Customers area) place *orders* (Sales area); every order *contains* *order_items*. `orders.user_id` and
`order_items.order_id` are the foreign keys — they are foreign keys **because** the two `relationships` entries point at them.
Scenario #1 (group *Buying*) replays transactions 1–3: T1 writes *users*, T2 writes *orders* then *order_items* (sub-steps 1
and 2 of one transaction), T3 updates that order (`where id = 100`) to `paid` — its values hold only the changed `status`.
