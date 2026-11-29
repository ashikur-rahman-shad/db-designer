/**
 * Shared look of the dummy-row bookkeeping columns (Tx, Sub, Step) in the dummy-data grid and the Scenarios panel.
 * They are not table data, so they get their own violet header and tint, and a heavier line separates them from
 * the table's columns.
 */
export const META_TH = "border-b border-r border-violet-200 bg-violet-100 px-2 py-1 align-bottom font-semibold text-violet-800";
export const META_TD = "border-b border-r border-violet-100 bg-violet-50 text-violet-950";
/** Added to the last bookkeeping column (header and cells): the divider before the table's own columns. */
export const META_LAST = "!border-r-2 !border-r-violet-300";
/** Header and cells of the table's own columns. */
export const DATA_TH = "border-b border-r border-slate-300 bg-slate-100 px-2 py-1 align-bottom";

/** Badge colours of a dummy row's action. */
export const ACTION_BADGE: Record<"create" | "update" | "delete", string> = {
  create: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  update: "bg-amber-100 text-amber-800 ring-amber-300",
  delete: "bg-red-100 text-red-800 ring-red-300",
};
