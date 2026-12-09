import { describe, expect, it } from "vitest";
import { newRegion, normalizeRegions } from "./factory";
import {
  MIN_REGION_POINTS, boundaryPoint, boxCrossesOutline, canvasPaintMode, cleanPoints, closestOnSegment, distance, edgeMidpoints,
  nearestEdge, openPath, perimeter, placeRegionLabel, pointInPolygon, polygonArea, polygonCentroid, regionBbox, regionLabelLayout,
  regionLabelPlacementAt, regionPaint, regionPath, regionsAt, rgba, translateEdge, translatePoints, withCornerAt,
} from "./region";
import type { Point } from "./types";
import { useEditor } from "@/store/editorStore";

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

describe("a region's label along its outline", () => {
  it("measures the whole closed outline", () => {
    expect(perimeter(square)).toBe(400);
    expect(perimeter(ell)).toBe(400); // the L cuts a corner out, but the outline is as long as the square's
    expect(perimeter([{ x: 0, y: 0 }])).toBe(0);
  });

  it("walks the outline from the first corner, with the normal pointing out of the shape", () => {
    // Half way along the top edge: the outside is up (negative y in screen coordinates).
    expect(boundaryPoint(square, 50)).toEqual({ at: { x: 50, y: 0 }, normal: { x: 0, y: -1 } });
    // Down the right edge: the outside is to the right.
    expect(boundaryPoint(square, 150)).toEqual({ at: { x: 100, y: 50 }, normal: { x: 1, y: 0 } });
    // Back along the bottom, then up the left edge.
    expect(boundaryPoint(square, 250)).toEqual({ at: { x: 50, y: 100 }, normal: { x: 0, y: 1 } });
    expect(boundaryPoint(square, 350)).toEqual({ at: { x: 0, y: 50 }, normal: { x: -1, y: 0 } });
    // The normal of the L's inner corner still points away from the shape.
    const inner = boundaryPoint(ell, 100 + 40 + 30)!;
    expect(pointInPolygon({ x: inner.at.x + inner.normal.x * 5, y: inner.at.y + inner.normal.y * 5 }, ell)).toBe(false);
    expect(boundaryPoint([{ x: 1, y: 1 }], 5)).toBeNull();
  });

  it("wraps, so a placement survives the outline changing", () => {
    expect(boundaryPoint(square, 450)).toEqual(boundaryPoint(square, 50));
    expect(boundaryPoint(square, -50)).toEqual(boundaryPoint(square, 350));
  });

  it("a label dropped outside goes to the nearest spot of the outline", () => {
    // Just above the top edge: a quarter of the way round the outline.
    expect(regionLabelPlacementAt(square, { x: 50, y: -12 })).toEqual({ side: "outside", distance: 50 });
    // Far away still lands on the outline: nothing is ever left floating off the shape.
    expect(regionLabelPlacementAt(square, { x: 900, y: 50 })).toEqual({ side: "outside", distance: 150 });
    expect(regionLabelPlacementAt([{ x: 0, y: 0 }], { x: 1, y: 1 })).toBeNull();
  });

  it("a label dropped inside stays exactly there, as an offset from the region's middle", () => {
    // The middle of this square is (50, 50), so a drop at (80, 20) is +30 / -30 from it.
    expect(regionLabelPlacementAt(square, { x: 80, y: 20 })).toEqual({ side: "inside", dx: 30, dy: -30 });
    expect(regionLabelPlacementAt(square, { x: 50, y: 50 })).toEqual({ side: "inside", dx: 0, dy: 0 });
    // Anywhere means anywhere: right up against the edge is allowed inside.
    expect(regionLabelPlacementAt(square, { x: 2, y: 50 })).toEqual({ side: "inside", dx: -48, dy: 0 });
  });

  it("an inside label travels with its region", () => {
    const box = { width: 40, height: 20 };
    const placement = regionLabelPlacementAt(square, { x: 80, y: 20 })!;
    expect(placeRegionLabel(square, placement, box).at).toEqual({ x: 80, y: 20 });
    // The same region 200px to the right: the label goes with it, no re-placing needed.
    const moved = translatePoints(square, 200, 0);
    expect(placeRegionLabel(moved, placement, box).at).toEqual({ x: 280, y: 20 });
  });

  it("holds an outside label clear of the outline", () => {
    const box = { width: 40, height: 20 };
    // No placement: the middle of the shape.
    expect(placeRegionLabel(square, null, box).at).toEqual({ x: 50, y: 50 });
    // Flat edge: half the block's height is enough to clear it.
    expect(placeRegionLabel(square, { side: "outside", distance: 50 }, box).at).toEqual({ x: 50, y: -10 });
    expect(pointInPolygon(placeRegionLabel(square, { side: "outside", distance: 150 }, box).at, square)).toBe(false);
  });

  it("an inside label keeps the same clearance from the edge as an outside one", () => {
    const box = { width: 40, height: 20 }, gap = 14;
    // Dropped right on the top edge: pushed back in until the block clears it, by exactly what it clears it by outside.
    const inn = placeRegionLabel(square, { side: "inside", dx: 0, dy: -50 }, box, gap).at;
    const out = placeRegionLabel(square, { side: "outside", distance: 50 }, box, gap).at;
    expect(inn).toEqual({ x: 50, y: 24 });
    expect(out).toEqual({ x: 50, y: -24 });
    expect(inn.y).toBe(-out.y); // mirror images about the edge
    // The block never touches the border, with its gap to spare.
    expect(boxCrossesOutline(square, inn, box.width + gap * 2 - 1, box.height + gap * 2 - 1)).toBe(false);
  });

  it("an inside label is pushed off every edge it comes near, corners included", () => {
    const box = { width: 40, height: 20 }, gap = 6;
    // Dropped into the top-left corner: both edges push, and it settles clear of both.
    const at = placeRegionLabel(square, { side: "inside", dx: -60, dy: -60 }, box, gap).at;
    expect(at).toEqual({ x: 26, y: 16 });
    expect(boxCrossesOutline(square, at, box.width + gap * 2 - 1, box.height + gap * 2 - 1)).toBe(false);
  });

  it("an inside label away from the edges is left exactly where it was put", () => {
    const box = { width: 20, height: 10 };
    expect(placeRegionLabel(square, { side: "inside", dx: 10, dy: -5 }, box, 6).at).toEqual({ x: 60, y: 45 });
  });

  it("a region too small to hold its label with clearance centres it", () => {
    const tiny: Point[] = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }];
    expect(placeRegionLabel(tiny, { side: "inside", dx: 15, dy: 15 }, { width: 300, height: 26 }, 14).at)
      .toEqual(polygonCentroid(tiny));
  });

  it("clears an upright edge by the block's WIDTH, not its height", () => {
    const box = { width: 120, height: 20 };
    // Half way down the right-hand edge: a wide label has to move out by half its width, or it would lie across it.
    expect(placeRegionLabel(square, { side: "outside", distance: 150 }, box).at).toEqual({ x: 160, y: 50 });
  });

  it("a wide label on a slanted edge ends up wholly on one side of it", () => {
    // The bug this covers: offsetting by half the height alone leaves a wide label straddling a diagonal border.
    const diagonal: Point[] = [{ x: 0, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }];
    const box = { width: 220, height: 26 };
    const at = placeRegionLabel(diagonal, { side: "outside", distance: 280 }, box).at;
    // Wholly on one side: the block (bar a hair, since it is placed exactly tangent) is clear of the outline.
    expect(boxCrossesOutline(diagonal, at, box.width - 1, box.height - 1)).toBe(false);
    expect(pointInPolygon(at, diagonal)).toBe(false);
  });

  it("the gap is extra air between the block and the outline", () => {
    const box = { width: 40, height: 20 };
    const tight = placeRegionLabel(square, { side: "outside", distance: 50 }, box, 0).at;
    const airy = placeRegionLabel(square, { side: "outside", distance: 50 }, box, 14).at;
    expect(tight).toEqual({ x: 50, y: -10 });
    expect(airy).toEqual({ x: 50, y: -24 });
    // The same gap holds an inside label off the edge: dropped at the very top, it stops 24px below it.
    expect(placeRegionLabel(square, { side: "inside", dx: 0, dy: -40 }, box, 14).at).toEqual({ x: 50, y: 24 });
  });

  it("a shape with no outline falls back to the middle", () => {
    expect(placeRegionLabel([{ x: 5, y: 5 }, { x: 5, y: 5 }], { side: "outside", distance: 10 }, { width: 40, height: 20 }))
      .toEqual({ at: { x: 5, y: 5 }, side: null });
  });
});

describe("normalizeRegions", () => {
  it("keeps a well-formed region, snapped, with its colours", () => {
    const [r] = normalizeRegions([{ id: "r1", label: "Billing", description: "d", points: [{ x: 2, y: 3 }, { x: 121, y: 0 }, { x: 118, y: 117 }], color: "#10B981", fillOpacity: 0.3, strokeOpacity: 0.9, strokeWidth: 3 }]);
    expect(r).toEqual({
      id: "r1", label: "Billing", description: "d", color: "#10B981",
      points: [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }],
      fillOpacity: 0.3, strokeOpacity: 0.9, strokeWidth: 3, labelPos: null, showDescription: false,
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

describe("regionLabelLayout: one layout for the canvas, the export and the panel", () => {
  const region = newRegion({ label: "Billing", description: "invoices\nand credit notes", showDescription: true, points: square, strokeWidth: 2 });

  it("measures the block from the text and reports where it ended up", () => {
    const mid = regionLabelLayout(region, { gap: 14 })!;
    expect(mid.desc).toEqual(["invoices", "and credit notes"]);
    expect(mid.labelH).toBeGreaterThan(0);
    expect(mid.width).toBeGreaterThan(0);
    // No placement of its own: the middle of the region, and the panel is told so.
    expect(mid.side).toBeNull();
    expect(mid.at).toEqual({ x: 50, y: 50 });
  });

  it("a region showing its description gets a box; a bare label does not", () => {
    const boxed = regionLabelLayout(region, { gap: 14 })!;
    const bare = regionLabelLayout({ ...region, showDescription: false }, { gap: 14 })!;
    expect(boxed.boxed).toBe(true);
    expect(bare.boxed).toBe(false);
    expect(bare.desc).toEqual([]);
    // The box has room to breathe around the same label, so it is the wider of the two.
    expect(boxed.width).toBeGreaterThan(bare.width);
    expect(boxed.height).toBeGreaterThan(bare.height);
  });

  it("shows a description only when the region asks for it, and nothing at all when there is nothing to show", () => {
    expect(regionLabelLayout({ ...region, showDescription: false }, { gap: 14 })!.desc).toEqual([]);
    expect(regionLabelLayout(newRegion({ points: square }), { gap: 14 })).toBeNull();
    // A description that is not shown is not a reason to draw anything.
    expect(regionLabelLayout(newRegion({ points: square, description: "d" }), { gap: 14 })).toBeNull();
    expect(regionLabelLayout(newRegion({ points: square, description: "d", showDescription: true }), { gap: 14 })!.boxed).toBe(true);
  });

  it("reports which side the label is on", () => {
    const onEdge = newRegion({ label: "Billing", points: square, labelPos: { side: "outside", distance: 50 } });
    expect(regionLabelLayout(onEdge, { gap: 14 })!.side).toBe("outside");
    const inside = newRegion({ label: "Billing", points: square, labelPos: { side: "inside", dx: 10, dy: 10 } });
    expect(regionLabelLayout(inside, { gap: 14 })!.side).toBe("inside");
  });
});

describe("region corners from the right-click menu, and edge dragging", () => {
  // A 400 × 400 square: corners 0 (top left), 1 (top right), 2 (bottom right), 3 (bottom left).
  const sq: Point[] = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }];

  it("a new corner goes into the nearest edge, snapped, wherever the click is", () => {
    // Inside, near the right edge → between corners 1 and 2.
    expect(withCornerAt(sq, { x: 370, y: 205 })).toEqual({ index: 2, points: [sq[0], sq[1], { x: 360, y: 200 }, sq[2], sq[3]] });
    // Outside, below the bottom edge → between corners 2 and 3.
    expect(withCornerAt(sq, { x: 120, y: 470 })?.index).toBe(3);
    // Near the top edge → right after corner 0.
    expect(withCornerAt(sq, { x: 200, y: 30 })?.index).toBe(1);
    // On an existing corner (after snapping): nothing to add.
    expect(withCornerAt(sq, { x: 395, y: 8 })).toBeNull();
  });

  it("dragging an edge moves both its corners; the last edge wraps to corner 0", () => {
    expect(translateEdge(sq, 1, 40, -80)).toEqual([sq[0], { x: 440, y: -80 }, { x: 440, y: 320 }, sq[3]]);
    expect(translateEdge(sq, 3, -40, 0)).toEqual([{ x: -40, y: 0 }, sq[1], sq[2], { x: -40, y: 400 }]);
  });

  it("store: addRegionPointAt inserts the corner and returns its index", () => {
    useEditor.setState({ data: { tableGroups: [], tables: [], relationships: [], regions: [newRegion({ id: "r", points: sq })], scenarios: [], scenarioGroups: [] }, viewing: null });
    expect(useEditor.getState().addRegionPointAt("r", { x: 370, y: 205 })).toBe(2);
    expect(useEditor.getState().data.regions[0].points).toHaveLength(5);
    expect(useEditor.getState().addRegionPointAt("r", { x: 0, y: 0 })).toBeNull();
  });
});
