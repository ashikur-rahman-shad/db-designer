/**
 * Geometry of the background regions (the polygon layer). Pure functions, no React / DOM: the canvas layer, the
 * properties panel and the SVG export all use these, so a region looks and behaves the same everywhere.
 *
 * A region's `points` are the corners in drawing order; the polygon is always closed (the last corner connects back
 * to the first), which is why nothing here ever stores a repeated closing point.
 */
import { snapPos } from "./grid";
import type { Point, Region } from "./types";

/** Fewer corners than this is not a shape; a region is never stored with fewer. */
export const MIN_REGION_POINTS = 3;

export interface Bbox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function regionBbox(points: Point[]): Bbox {
  if (points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Signed area × 2 (positive = counter-clockwise in screen coordinates). */
function cross2(points: Point[]): number {
  let a = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const p = points[i], q = points[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  return a;
}

/** Area of the (closed) polygon in world px², always ≥ 0. */
export function polygonArea(points: Point[]): number {
  return points.length < 3 ? 0 : Math.abs(cross2(points)) / 2;
}

/**
 * Where a region's label sits: the polygon's centroid, or the middle of its bounding box for a degenerate
 * (zero-area) shape, so the label never lands at the origin.
 */
export function polygonCentroid(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  const a = cross2(points);
  if (points.length < 3 || a === 0) {
    const b = regionBbox(points);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }
  let cx = 0, cy = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const p = points[i], q = points[(i + 1) % n];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** True when `p` lies inside the closed polygon (ray casting; points exactly on an edge may fall either way). */
export function pointInPolygon(p: Point, points: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** SVG path of the closed polygon ("" for fewer than 2 points). */
export function regionPath(points: Point[]): string {
  if (points.length < 2) return "";
  return `M ${points.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`;
}

/** Open path through the points, as drawn while a region is still being outlined ("" for fewer than 2 points). */
export function openPath(points: Point[]): string {
  if (points.length < 2) return "";
  return `M ${points.map((p) => `${p.x} ${p.y}`).join(" L ")}`;
}

export function translatePoints(points: Point[], dx: number, dy: number): Point[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

export function snapPoints(points: Point[]): Point[] {
  return points.map((p) => ({ x: snapPos(p.x), y: snapPos(p.y) }));
}

/** The point of segment a→b nearest to `p`. */
export function closestOnSegment(a: Point, b: Point, p: Point): Point {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { ...a };
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The edge of the closed polygon nearest to `p`: `index` is the corner the edge starts at (so a new corner
 * inserted at `index + 1` splits that edge), `at` the nearest point on it and `dist` how far away it is.
 */
export function nearestEdge(points: Point[], p: Point): { index: number; at: Point; dist: number } | null {
  if (points.length < 2) return null;
  let best = { index: 0, at: points[0], dist: Infinity };
  for (let i = 0; i < points.length; i++) {
    const at = closestOnSegment(points[i], points[(i + 1) % points.length], p);
    const dist = distance(at, p);
    if (dist < best.dist) best = { index: i, at, dist };
  }
  return best;
}

/** Midpoint of every edge of the closed polygon, in edge order (edge `i` runs from corner `i` to corner `i + 1`). */
export function edgeMidpoints(points: Point[]): Point[] {
  if (points.length < 2) return [];
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  });
}

/**
 * Clean up corners drawn by hand: snapped to the placement grid, with corners that landed on top of their neighbour (or on the
 * first corner, i.e. the shape was closed by hand) dropped — closing is implicit, so a repeated corner is never kept.
 */
export function cleanPoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of snapPoints(points)) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    out.push(p);
  }
  while (out.length > 1) {
    const first = out[0], last = out[out.length - 1];
    if (first.x !== last.x || first.y !== last.y) break;
    out.pop();
  }
  return out;
}

/**
 * `#rgb` / `#rrggbb` as `rgba(r, g, b, a)`. The translucency lives in the colour itself, never in a `fill-opacity` /
 * `opacity` attribute: one paint string works the same in the DOM, in inline SVG and in an exported SVG file.
 * A colour that is not hex is returned unchanged (the normalizer only ever stores hex).
 */
export function rgba(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${Math.round(Math.min(1, Math.max(0, alpha)) * 1000) / 1000})`;
}

/** `pct`% of hex colour `a` mixed into hex colour `b`, as `#rrggbb`; null when either is not a hex colour. */
function blendHex(a: string, pct: number, b: string): string | null {
  const parse = (c: string) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
    if (!m) return null;
    const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  const x = parse(a), y = parse(b);
  if (!x || !y) return null;
  const f = Math.min(1, Math.max(0, pct / 100));
  return "#" + x.map((v, i) => Math.round(v * f + y[i] * (1 - f)).toString(16).padStart(2, "0")).join("");
}

/** How a region is painted. */
export type RegionPaintMode =
  /**
   * The finished look: the region's colour mixed into the surface it lies on — a **solid** paint, nothing shows
   * through it. Used wherever a region is just part of the picture: the tables layer (where regions sit behind the
   * tables, so the tables are unaffected), the properties preview and the SVG export. Because it is solid, the canvas
   * and the exported file show the very same colour, whatever is behind them (the grid, the canvas background, nothing).
   */
  | "solid"
  /**
   * The working look, used only while the region layer is the active one and sits above the tables: the same colour,
   * really translucent (the alpha is in the colour, never an `opacity` attribute), so the tables a region is being
   * drawn over stay visible through it.
   */
  | "working";

export interface RegionPaintOptions {
  mode?: RegionPaintMode;
  /**
   * What a solid region is mixed into. A hex colour gives a hex result (for a standalone SVG file, where a CSS
   * function would not be understood); anything else — by default the canvas's own `--paper` — gives a `color-mix()`,
   * so the canvas follows the theme.
   */
  paper?: string;
}

/**
 * Which of the two looks a region gets **on the canvas**:
 *  - the region layer is the active one — it lies over the tables, so it has to be see-through;
 *  - the grid is shown — the grid is drawn under the regions, so they have to be see-through for it to carry on
 *    through them;
 *  - otherwise the finished, solid look (the one the SVG export also draws).
 */
export function canvasPaintMode({ layerActive, showGrid }: { layerActive: boolean; showGrid: boolean }): RegionPaintMode {
  return layerActive || showGrid ? "working" : "solid";
}

/**
 * A region's body and border paint: both the region's one colour, each with its own strength / translucency.
 * The canvas, the properties preview and the SVG export all paint from this one function.
 */
export function regionPaint(region: Region, { mode = "solid", paper = "var(--paper)" }: RegionPaintOptions = {}): { fill: string; stroke: string } {
  if (mode === "working") return { fill: rgba(region.color, region.fillOpacity), stroke: rgba(region.color, region.strokeOpacity) };
  const solid = (strength: number) => {
    const pct = Math.round(Math.min(1, Math.max(0, strength)) * 100);
    return blendHex(region.color, pct, paper) ?? `color-mix(in srgb, ${region.color} ${pct}%, ${paper})`;
  };
  return { fill: solid(region.fillOpacity), stroke: solid(region.strokeOpacity) };
}

/** Regions whose shape contains `p`, topmost (last painted) first. */
export function regionsAt(regions: Region[], p: Point): Region[] {
  return regions.filter((r) => pointInPolygon(p, r.points)).reverse();
}
