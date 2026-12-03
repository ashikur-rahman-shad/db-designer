/**
 * The two grids of the diagram. Its own module so that geometry helpers can snap without importing the factories.
 *
 * They are deliberately different things:
 *  - `GRID` is the **layout quantum**: row heights and table widths are rounded up to it, line clearances and the stored
 *    `bend` of a relationship are counted in it. Changing it would reshape every table and move every bent line, so it
 *    stays at 10.
 *  - `PLACE_GRID` is the **placement grid**: the squares drawn on the canvas, and what positions snap to — where a table
 *    sits, where a region's corner lands. Coarser, because placing things by hand wants bigger steps than the metrics
 *    of a table row do.
 */
export const GRID = 10;

/** The placement grid: one square's side is 4 layout squares. */
export const PLACE_GRID = 4 * GRID;

/** Rounds to the nearest multiple of `g` (the layout quantum by default). */
export const snap = (v: number, g = GRID) => Math.round(v / g) * g;

/** Snaps a position on the canvas (a table, a region corner, a line's adjusting dot) to the placement grid. */
export const snapPos = (v: number) => snap(v, PLACE_GRID);

/** The first placement-grid line at or after / at or before `v`. */
export const ceilPos = (v: number) => Math.ceil(v / PLACE_GRID) * PLACE_GRID;
export const floorPos = (v: number) => Math.floor(v / PLACE_GRID) * PLACE_GRID;
