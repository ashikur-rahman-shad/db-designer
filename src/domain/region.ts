/**
 * Geometry of the background regions (the polygon layer). Pure functions, no React / DOM: the canvas layer, the
 * properties panel and the SVG export all use these, so a region looks and behaves the same everywhere.
 *
 * A region's `points` are the corners in drawing order; the polygon is always closed (the last corner connects back
 * to the first), which is why nothing here ever stores a repeated closing point.
 */
import { snapPos } from "./grid";
import { textWidth } from "./textMetrics";
import type { Point, Region, RegionLabelPlacement } from "./types";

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

/**
 * The outline with a new corner at `at` (snapped to the placement grid), put into the edge nearest to it — so the
 * shape changes as little as possible wherever the point is (inside, outside or on the outline). Null when the snapped
 * point is already a corner.
 */
export function withCornerAt(points: Point[], at: Point): { points: Point[]; index: number } | null {
  const c = { x: snapPos(at.x), y: snapPos(at.y) };
  if (points.some((p) => p.x === c.x && p.y === c.y)) return null;
  const e = nearestEdge(points, c);
  if (!e) return null;
  const index = e.index + 1;
  return { points: [...points.slice(0, index), c, ...points.slice(index)], index };
}

/** The outline with edge `edge` (from corner `edge` to corner `edge + 1`, wrapping) moved by `dx`, `dy`: both its ends move. */
export function translateEdge(points: Point[], edge: number, dx: number, dy: number): Point[] {
  const a = edge, b = (edge + 1) % points.length;
  return points.map((p, i) => (i === a || i === b ? { x: p.x + dx, y: p.y + dy } : p));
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

/** Length of the whole closed outline. */
export function perimeter(points: Point[]): number {
  if (points.length < 2) return 0;
  return points.reduce((sum, p, i) => sum + distance(p, points[(i + 1) % points.length]), 0);
}

/**
 * The point `dist` px along the closed outline from the first corner, with the unit normal of the edge it lands on,
 * pointing **out of** the shape. `dist` wraps, so a placement survives the outline growing or shrinking.
 */
export function boundaryPoint(points: Point[], dist: number): { at: Point; normal: Point } | null {
  const total = perimeter(points);
  if (points.length < 2 || total === 0) return null;
  let d = ((dist % total) + total) % total;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const len = distance(a, b);
    if (len === 0) continue;
    if (d <= len) {
      const t = d / len;
      const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      // One of the two normals of the edge; the one that points inward is flipped, so "outside" always means outside.
      // (`+ 0` turns a -0 component, which an axis-aligned edge produces, into plain 0.)
      let normal = { x: (b.y - a.y) / len + 0, y: -(b.x - a.x) / len + 0 };
      const step = Math.min(1, len / 4);
      if (pointInPolygon({ x: at.x + normal.x * step, y: at.y + normal.y * step }, points)) normal = { x: -normal.x + 0, y: -normal.y + 0 };
      return { at, normal };
    }
    d -= len;
  }
  return { at: { ...points[0] }, normal: { x: 0, y: -1 } };
}

/** The spot `dist` px along the closed outline, as a distance from the first corner (for an outside placement). */
export function boundaryDistanceOf(points: Point[], p: Point): number {
  let best = { distance: 0, gap: Infinity };
  let cum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const at = closestOnSegment(a, b, p);
    const gap = distance(at, p);
    if (gap < best.gap) best = { distance: cum + distance(a, at), gap };
    cum += distance(a, b);
  }
  return Math.round(best.distance);
}

/**
 * Where a label dropped at `p` belongs. Inside the region, `p` itself is the answer (kept as an offset from the
 * region's middle, so it travels with the region); outside it, the nearest spot along the outline, where the label is
 * held clear of the edge. Dragging a label in and out of a region therefore moves it between the two behaviours.
 */
export function regionLabelPlacementAt(points: Point[], p: Point): RegionLabelPlacement | null {
  if (points.length < 2) return null;
  if (pointInPolygon(p, points)) {
    const c = polygonCentroid(points);
    return { side: "inside", dx: Math.round(p.x - c.x), dy: Math.round(p.y - c.y) };
  }
  return { side: "outside", distance: boundaryDistanceOf(points, p) };
}

/** An upright box of `w` × `h`: how far its outline reaches from its centre in direction `n` (a unit vector). */
const boxReach = (w: number, h: number, n: Point) => (w / 2) * Math.abs(n.x) + (h / 2) * Math.abs(n.y);

/** Does the segment a→b touch the upright box x1..x2 / y1..y2? (Liang–Barsky; a segment inside the box counts.) */
function segmentHitsBox(a: Point, b: Point, x1: number, y1: number, x2: number, y2: number): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - x1, x2 - a.x, a.y - y1, y2 - a.y];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false; // parallel to this side and outside it
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

/** True when the outline runs through the upright `w` × `h` box centred at `c` — i.e. the box is not wholly on one side. */
export function boxCrossesOutline(points: Point[], c: Point, w: number, h: number): boolean {
  const x1 = c.x - w / 2, x2 = c.x + w / 2, y1 = c.y - h / 2, y2 = c.y + h / 2;
  return points.some((a, i) => segmentHitsBox(a, points[(i + 1) % points.length], x1, y1, x2, y2));
}

/** Where a region's label ended up: `side` is null when it is simply in the middle of the region. */
export interface RegionLabelSpot {
  at: Point;
  side: RegionLabelPlacement["side"] | null;
}

/** The unit normal of edge `i` pointing **into** the shape, or null for a zero-length edge. */
function edgeNormalInward(points: Point[], i: number): Point | null {
  const a = points[i], b = points[(i + 1) % points.length];
  const len = distance(a, b);
  if (len === 0) return null;
  let n = { x: (b.y - a.y) / len + 0, y: -(b.x - a.x) / len + 0 };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const step = Math.min(1, len / 4);
  if (!pointInPolygon({ x: mid.x + n.x * step, y: mid.y + n.y * step }, points)) n = { x: -n.x + 0, y: -n.y + 0 };
  return n;
}

/**
 * `desired`, moved just far enough into the shape that the block keeps `gap` px of air from every edge it is near —
 * the same clearance an outside label gets, so a label inside a region never touches its border either. An edge the
 * block has come too close to pushes it straight back along that edge's normal, by exactly what is missing; a few
 * passes settle the corners, where two edges push at once.
 */
function holdInside(points: Point[], desired: Point, box: { width: number; height: number }, gap: number): Point {
  const { width: w, height: h } = box;
  const halfW = w / 2 + gap, halfH = h / 2 + gap;
  let at = desired;
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      // Only edges the block has actually reached: an edge across the shape may share a line with it and mean nothing.
      if (!segmentHitsBox(a, b, at.x - halfW, at.y - halfH, at.x + halfW, at.y + halfH)) continue;
      const n = edgeNormalInward(points, i);
      if (!n) continue;
      const need = boxReach(w, h, n) + gap;
      const d = (at.x - a.x) * n.x + (at.y - a.y) * n.y; // how far inside this edge the block's centre is
      if (d < need - 0.01) {
        at = { x: at.x + n.x * (need - d), y: at.y + n.y * (need - d) };
        moved = true;
      }
    }
    if (!moved) return at;
  }
  // The region cannot hold the block with its clearance at all: its middle is the most "inside" spot there is.
  return boxCrossesOutline(points, at, w + gap * 2 - 1, h + gap * 2 - 1) ? polygonCentroid(points) : at;
}

/**
 * Where a region's label block is drawn:
 *  - no placement of its own → the middle of the region;
 *  - **inside** → wherever it was put (an offset from that middle), held off the edges by the same clearance an
 *    outside label gets: anywhere in the region, but never touching its border;
 *  - **outside** → clear of the outline at its spot, **the whole block**, with `gap` px of air between the two.
 *
 * How far "clear" is depends on the angle of the edge: a wide label beside a steep edge has to move much further than
 * beside a flat one, or it would straddle the border. That is `boxReach`, the box's own extent in the direction it is
 * pushed. A corner just past the label can still cut into the block, so it is then pushed on a little at a time until
 * the outline runs clear of it.
 */
export function placeRegionLabel(
  points: Point[],
  placement: RegionLabelPlacement | null,
  box: { width: number; height: number },
  gap = 0,
): RegionLabelSpot {
  const middle = polygonCentroid(points);
  if (!placement) return { at: middle, side: null };
  if (placement.side === "inside") {
    return { at: holdInside(points, { x: middle.x + placement.dx, y: middle.y + placement.dy }, box, gap), side: "inside" };
  }
  const b = boundaryPoint(points, placement.distance);
  if (!b) return { at: middle, side: null };
  const reach = boxReach(box.width, box.height, b.normal) + gap;
  const base = { x: b.at.x + b.normal.x * reach, y: b.at.y + b.normal.y * reach };
  const step = Math.max(4, Math.min(box.width, box.height) / 2);
  let at = base;
  for (let i = 0; i < 12; i++) {
    // A hair smaller, so the block merely *touching* the outline — which is exactly what `reach` arranges — does not
    // count as crossing it and send the label off on another step.
    if (!boxCrossesOutline(points, at, box.width - 1, box.height - 1)) return { at, side: "outside" };
    at = { x: at.x + b.normal.x * step, y: at.y + b.normal.y * step };
  }
  return { at: base, side: "outside" };
}

/** A region's label block: the biggest text on the canvas, with its description in smaller type under it. */
export const REGION_LABEL_SIZE = 28;
export const REGION_DESC_SIZE = 15;
export const REGION_DESC_LINE = 19;
/** At most this many lines of the description are drawn. */
const DESC_LINES = 3;
/**
 * Air around the text inside its block, so the gap to the outline is measured from the block, not from the glyphs.
 * A boxed label (one showing its description) gets more, because the box is drawn and has to breathe.
 */
const BLOCK_PAD = { x: 4, y: 3 };
const BOX_PAD = { x: 14, y: 10 };

/** The whole label of a region, laid out: what to draw, how big it is, and where it goes. */
export interface RegionLabelLayout extends RegionLabelSpot {
  /** The description lines drawn under the label (none unless the region shows its description). */
  desc: string[];
  /** Draw the block as a box: a region showing its description does, a bare label does not. */
  boxed: boolean;
  /** Height of the label's own line; 0 when the region has no label. */
  labelH: number;
  /** The block, text plus its padding. */
  width: number;
  height: number;
}

/**
 * The region's label, laid out the one way: the canvas, the SVG export and the properties panel all read it from
 * here, so what is drawn, what is exported and what the panel says can never drift apart.
 *
 * Returns null when there is nothing to draw.
 */
export function regionLabelLayout(region: Region, { gap }: { gap: number }): RegionLabelLayout | null {
  const desc = region.showDescription && region.description ? region.description.split("\n").filter(Boolean).slice(0, DESC_LINES) : [];
  const boxed = desc.length > 0;
  if (!region.label && !boxed) return null;
  const pad = boxed ? BOX_PAD : BLOCK_PAD;
  const labelH = region.label ? REGION_LABEL_SIZE : 0;
  const height = labelH + desc.length * REGION_DESC_LINE + pad.y * 2;
  const width = Math.max(
    region.label ? textWidth(region.label, REGION_LABEL_SIZE, { bold: true }) : 0,
    ...desc.map((l) => textWidth(l, REGION_DESC_SIZE)),
  ) + pad.x * 2;
  // The border sits astride the outline, so half of it eats into the gap.
  const spot = placeRegionLabel(region.points, region.labelPos, { width, height }, gap + region.strokeWidth / 2);
  return { ...spot, desc, boxed, labelH, width, height };
}

/** Regions whose shape contains `p`, topmost (last painted) first. */
export function regionsAt(regions: Region[], p: Point): Region[] {
  return regions.filter((r) => pointInPolygon(p, r.points)).reverse();
}
