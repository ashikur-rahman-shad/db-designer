import { describe, expect, it } from "vitest";
import { newRegion, normalizeRegions } from "./factory";
import {
  MIN_REGION_POINTS, canvasPaintMode, cleanPoints, closestOnSegment, edgeMidpoints, nearestEdge, openPath, pointInPolygon,
  polygonArea, polygonCentroid, regionBbox, regionPaint, regionPath, regionsAt, rgba, translatePoints,
} from "./region";
import type { Point } from "./types";

const square: Point[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
/** An L shape: proof that the geometry is not quietly assuming convex polygons. */
const ell: Point[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 40, y: 40 }, { x: 40, y: 100 }, { x: 0, y: 100 }];

describe("region geometry", () => {
  it("bbox and area of a closed polygon", () => {
    expect(regionBbox(square)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(polygonArea(square)).toBe(10000);
    // The L is the square minus the 60×60 corner that is cut out.
    expect(polygonArea(ell)).toBe(10000 - 3600);
    expect(polygonArea([{ x: 0, y: 0 }, { x: 10, y: 10 }])).toBe(0);
  });

  it("the centroid of a concave shape stays inside it, and a flat shape falls back to its bbox centre", () => {
    expect(polygonCentroid(square)).toEqual({ x: 50, y: 50 });
    expect(pointInPolygon(polygonCentroid(ell), ell)).toBe(true);
    // Three corners on one line have no area: the middle of the bounding box is used instead of dividing by zero.
    expect(polygonCentroid([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).toEqual({ x: 10, y: 0 });
    expect(polygonCentroid([])).toEqual({ x: 0, y: 0 });
  });

  it("point-in-polygon follows the real outline, not the bounding box", () => {
    expect(pointInPolygon({ x: 50, y: 50 }, square)).toBe(true);
    expect(pointInPolygon({ x: 150, y: 50 }, square)).toBe(false);
    // Inside the L's bounding box, but in the cut-out corner.
    expect(pointInPolygon({ x: 80, y: 80 }, ell)).toBe(false);
    expect(pointInPolygon({ x: 20, y: 80 }, ell)).toBe(true);
  });

  it("closed paths repeat nothing and end with Z; the drawing path stays open", () => {
    expect(regionPath(square)).toBe("M 0 0 L 100 0 L 100 100 L 0 100 Z");
    expect(openPath(square)).toBe("M 0 0 L 100 0 L 100 100 L 0 100");
    expect(regionPath([{ x: 0, y: 0 }])).toBe("");
    expect(openPath([{ x: 0, y: 0 }])).toBe("");
  });

  it("edge midpoints include the closing edge, in edge order", () => {
    expect(edgeMidpoints(square)).toEqual([{ x: 50, y: 0 }, { x: 100, y: 50 }, { x: 50, y: 100 }, { x: 0, y: 50 }]);
  });

  it("nearestEdge names the corner the edge starts at, so index + 1 splits it", () => {
    const hit = nearestEdge(square, { x: 50, y: -8 })!;
    expect(hit.index).toBe(0);
    expect(hit.at).toEqual({ x: 50, y: 0 });
    expect(hit.dist).toBe(8);
    // The closing edge (last corner back to the first) is an edge like any other.
    expect(nearestEdge(square, { x: -5, y: 50 })!.index).toBe(3);
    expect(nearestEdge([{ x: 0, y: 0 }], { x: 1, y: 1 })).toBeNull();
  });

  it("closestOnSegment clamps to the segment's ends", () => {
    const a = { x: 0, y: 0 }, b = { x: 10, y: 0 };
    expect(closestOnSegment(a, b, { x: 5, y: 9 })).toEqual({ x: 5, y: 0 });
    expect(closestOnSegment(a, b, { x: -4, y: 2 })).toEqual({ x: 0, y: 0 });
    expect(closestOnSegment(a, b, { x: 40, y: 2 })).toEqual({ x: 10, y: 0 });
    expect(closestOnSegment(a, a, { x: 3, y: 3 })).toEqual({ x: 0, y: 0 });
  });

  it("translatePoints moves every corner and leaves the original alone", () => {
    const moved = translatePoints(square, 5, -5);
    expect(moved[0]).toEqual({ x: 5, y: -5 });
    expect(square[0]).toEqual({ x: 0, y: 0 });
  });

  it("cleanPoints snaps to the placement grid and drops corners that repeat (so a hand-closed shape is not doubled)", () => {
    expect(cleanPoints([{ x: 3, y: 4 }, { x: 117, y: 2 }])).toEqual([{ x: 0, y: 0 }, { x: 120, y: 0 }]);
    // Two presses on the same spot, and a last corner that closed the shape by hand.
    const drawn = [{ x: 2, y: 3 }, { x: 118, y: 1 }, { x: 121, y: 4 }, { x: 119, y: 117 }, { x: 1, y: 2 }];
    expect(cleanPoints(drawn)).toEqual([{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }]);
    // Two corners a few pixels apart land on the same square: only one is kept.
    expect(cleanPoints([{ x: 2, y: 2 }, { x: 11, y: 9 }])).toEqual([{ x: 0, y: 0 }]);
  });

  it("a finished region is solid: its colour mixed into the paper, body and border from the same colour", () => {
    const r = newRegion({ color: "#8b5cf6", fillOpacity: 0.2, strokeOpacity: 0.75 });
    // On the canvas the paper is a theme variable, so the mix stays a CSS function and follows the theme.
    expect(regionPaint(r)).toEqual({
      fill: "color-mix(in srgb, #8b5cf6 20%, var(--paper))",
      stroke: "color-mix(in srgb, #8b5cf6 75%, var(--paper))",
    });
    // A hex paper (an SVG file) is mixed here and comes out as a plain hex colour: no CSS, no opacity to honour.
    expect(regionPaint(r, { paper: "#ffffff" })).toEqual({ fill: "#e8defd", stroke: "#a885f8" });
  });

  it("the canvas asks for the see-through look while the layer is worked on or the grid is shown", () => {
    expect(canvasPaintMode({ layerActive: false, showGrid: false })).toBe("solid");
    // The grid is drawn under the regions: they have to be see-through for it to carry on through them.
    expect(canvasPaintMode({ layerActive: false, showGrid: true })).toBe("working");
    // The active region layer lies over the tables, grid or no grid.
    expect(canvasPaintMode({ layerActive: true, showGrid: false })).toBe("working");
    expect(canvasPaintMode({ layerActive: true, showGrid: true })).toBe("working");
  });

  it("the working look, used while the region layer is on top of the tables, is really translucent", () => {
    const r = newRegion({ color: "#8b5cf6", fillOpacity: 0.2, strokeOpacity: 0.75 });
    const paint = regionPaint(r, { mode: "working" });
    expect(paint.fill).toBe("rgba(139, 92, 246, 0.2)");
    expect(paint.stroke).toBe("rgba(139, 92, 246, 0.75)");
  });

  it("rgba understands both hex forms, clamps the alpha and leaves other colours alone", () => {
    expect(rgba("#fff", 1)).toBe("rgba(255, 255, 255, 1)");
    expect(rgba("#10b981", 0.1234)).toBe("rgba(16, 185, 129, 0.123)");
    expect(rgba("#000000", -2)).toBe("rgba(0, 0, 0, 0)");
    expect(rgba("#000000", 5)).toBe("rgba(0, 0, 0, 1)");
    expect(rgba("currentColor", 0.5)).toBe("currentColor");
  });

  it("regionsAt returns the regions under a point, topmost (painted last) first", () => {
    const back = newRegion({ id: "r1", points: square });
    const front = newRegion({ id: "r2", points: square });
    const far = newRegion({ id: "r3", points: translatePoints(square, 500, 0) });
    expect(regionsAt([back, front, far], { x: 50, y: 50 }).map((r) => r.id)).toEqual(["r2", "r1"]);
    expect(regionsAt([back, front, far], { x: 550, y: 50 }).map((r) => r.id)).toEqual(["r3"]);
  });
});

describe("normalizeRegions", () => {
  it("keeps a well-formed region, snapped, with its colours", () => {
    const [r] = normalizeRegions([{ id: "r1", label: "Billing", description: "d", points: [{ x: 2, y: 3 }, { x: 121, y: 0 }, { x: 118, y: 117 }], color: "#10B981", fillOpacity: 0.3, strokeOpacity: 0.9, strokeWidth: 3 }]);
    expect(r).toEqual({
      id: "r1", label: "Billing", description: "d", color: "#10B981",
      points: [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }],
      fillOpacity: 0.3, strokeOpacity: 0.9, strokeWidth: 3,
    });
  });

  it("drops shapes that cannot be drawn and junk entries", () => {
    expect(normalizeRegions([{ points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }])).toEqual([]);
    expect(normalizeRegions([{ points: [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 9, y: 9 }] }])).toEqual([]); // all snap onto one square
    expect(normalizeRegions([null, 7, "x", {}])).toEqual([]);
    expect(normalizeRegions("nope")).toEqual([]);
    expect(normalizeRegions([{ points: [{ x: 0, y: 0 }, { x: NaN, y: 0 }, { x: 80, y: 80 }, { x: 0, y: 160 }] }])[0].points)
      .toEqual([{ x: 0, y: 0 }, { x: 80, y: 80 }, { x: 0, y: 160 }]);
  });

  it("repairs bad values and makes ids unique", () => {
    const def = newRegion();
    const out = normalizeRegions([
      { id: "same", points: square, color: "not a colour", fillOpacity: 4, strokeOpacity: -1, strokeWidth: 999, label: 7 },
      { id: "same", points: square },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].id).toBe("same");
    expect(out[1].id).not.toBe("same");
    expect(out[0]).toMatchObject({ color: def.color, fillOpacity: 1, strokeOpacity: 0, strokeWidth: 20, label: "", description: "" });
  });

  it("a region always keeps at least the minimum number of corners", () => {
    expect(normalizeRegions([{ points: square }])[0].points.length).toBeGreaterThanOrEqual(MIN_REGION_POINTS);
  });
});
