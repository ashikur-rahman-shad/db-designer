import { beforeEach, describe, expect, it } from "vitest";
import { emptyDesignData } from "@/domain/factory";
import { MIN_REGION_POINTS } from "@/domain/region";
import type { Design, Point } from "@/domain/types";
import { focusDimStrength } from "@/domain/viewOptions";
import { activeScenarioFocus, useEditor } from "./editorStore";

/** On the placement grid (multiples of 40), so that storing it back changes nothing. */
const square: Point[] = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }, { x: 0, y: 120 }];

const design = (): Design => ({
  id: "d", name: "n", shortDescription: "", longDescription: "", createdAt: "", updatedAt: "", data: emptyDesignData(),
});

const regions = () => useEditor.getState().data.regions;

describe("region actions", () => {
  beforeEach(() => {
    useEditor.getState().load(design(), { latest: 0, changedSinceVersion: false });
    useEditor.getState().setMode("edit");
  });

  it("adds a region, snaps and cleans its outline, selects it and gives it a label and a colour", () => {
    const id = useEditor.getState().addRegion([{ x: 5, y: 3 }, { x: 115, y: 2 }, { x: 121, y: 122 }, { x: 3, y: 118 }, { x: 5, y: 3 }]);
    expect(id).toBeTruthy();
    const [r] = regions();
    // The hand-closed last corner is dropped: the polygon closes itself.
    expect(r.points).toEqual(square);
    expect(r.label).toBe("Region 1");
    expect(r.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(useEditor.getState().selection).toEqual({ type: "region", id });
    // It is design content, so it counts as an edit (autosave + undo).
    expect(useEditor.getState().rev).toBe(1);
    expect(useEditor.getState().saveStatus).toBe("dirty");
  });

  it("refuses an outline that is not a shape", () => {
    expect(useEditor.getState().addRegion([{ x: 0, y: 0 }, { x: 50, y: 50 }])).toBeNull();
    expect(regions()).toHaveLength(0);
    expect(useEditor.getState().rev).toBe(0);
  });

  it("numbers new regions past the ones already there and cycles the palette", () => {
    useEditor.getState().addRegion(square);
    useEditor.getState().addRegion(square);
    expect(regions().map((r) => r.label)).toEqual(["Region 1", "Region 2"]);
    expect(regions()[0].color).not.toBe(regions()[1].color);
  });

  it("updates the label, description and the one colour the body and border share", () => {
    const id = useEditor.getState().addRegion(square)!;
    useEditor.getState().updateRegion(id, { label: "Billing", description: "invoices", color: "#ef4444", fillOpacity: 0.25, strokeOpacity: 0.8, strokeWidth: 4 });
    expect(regions()[0]).toMatchObject({ label: "Billing", description: "invoices", color: "#ef4444", fillOpacity: 0.25, strokeOpacity: 0.8, strokeWidth: 4 });
  });

  it("moving and reshaping go through setRegionPoints, which snaps and never leaves less than a shape", () => {
    const id = useEditor.getState().addRegion(square)!;
    useEditor.getState().setRegionPoints(id, square.map((p) => ({ x: p.x + 43, y: p.y - 37 })));
    expect(regions()[0].points).toEqual([{ x: 40, y: -40 }, { x: 160, y: -40 }, { x: 160, y: 80 }, { x: 40, y: 80 }]);
    useEditor.getState().setRegionPoints(id, [{ x: 0, y: 0 }, { x: 40, y: 40 }]);
    expect(regions()[0].points).toHaveLength(4); // refused
  });

  it("corners can be added by splitting an edge and removed again, down to the minimum", () => {
    const id = useEditor.getState().addRegion(square)!;
    useEditor.getState().insertRegionPoint(id, 1, { x: 52, y: 3 });
    expect(regions()[0].points).toEqual([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }, { x: 0, y: 120 }]);
    useEditor.getState().deleteRegionPoint(id, 1);
    expect(regions()[0].points).toEqual(square);
    useEditor.getState().deleteRegionPoint(id, 0);
    expect(regions()[0].points).toHaveLength(MIN_REGION_POINTS);
    useEditor.getState().deleteRegionPoint(id, 0); // would leave 2 corners: refused
    expect(regions()[0].points).toHaveLength(MIN_REGION_POINTS);
  });

  it("paint order can be changed; deleting a region clears its selection and leaves the others", () => {
    const back = useEditor.getState().addRegion(square)!;
    const front = useEditor.getState().addRegion(square)!;
    useEditor.getState().moveRegionToEnd(back, "front");
    expect(regions().map((r) => r.id)).toEqual([front, back]);
    useEditor.getState().moveRegionToEnd(back, "back");
    expect(regions().map((r) => r.id)).toEqual([back, front]);

    useEditor.getState().select({ type: "region", id: back });
    useEditor.getState().deleteRegion(back);
    expect(regions().map((r) => r.id)).toEqual([front]);
    expect(useEditor.getState().selection).toBeNull();
  });

  it("drawing a region can be undone in one step", () => {
    useEditor.getState().addRegion(square);
    useEditor.getState().undo();
    expect(regions()).toHaveLength(0);
    useEditor.getState().redo();
    expect(regions()).toHaveLength(1);
  });

  it("a region selection is dropped when the design is reloaded without it", () => {
    const id = useEditor.getState().addRegion(square)!;
    useEditor.getState().select({ type: "region", id });
    useEditor.getState().undo();
    expect(useEditor.getState().selection).toBeNull();
  });

  it("View mode refuses every region edit", () => {
    const id = useEditor.getState().addRegion(square)!;
    useEditor.getState().setMode("view");
    expect(useEditor.getState().addRegion(square)).toBeNull();
    useEditor.getState().updateRegion(id, { label: "nope" });
    useEditor.getState().setRegionPoints(id, [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }]);
    useEditor.getState().deleteRegion(id);
    expect(regions()).toHaveLength(1);
    expect(regions()[0].label).toBe("Region 1");
    expect(regions()[0].points).toEqual(square);
  });
});

describe("canvas layers", () => {
  beforeEach(() => {
    useEditor.getState().load(design(), { latest: 0, changedSinceVersion: false });
    useEditor.getState().setMode("edit");
  });

  it("starts on the tables layer", () => {
    expect(useEditor.getState().activeLayer).toBe("tables");
  });

  it("switching layers drops the selection", () => {
    const id = useEditor.getState().addTable(0, 0);
    expect(useEditor.getState().selection).toEqual({ type: "table", id });
    useEditor.getState().setActiveLayer("regions");
    expect(useEditor.getState().selection).toBeNull();
  });

  it("the layer is view state: switching it is never an edit", () => {
    const rev = useEditor.getState().rev;
    useEditor.getState().setActiveLayer("regions");
    expect(useEditor.getState().rev).toBe(rev);
  });

  it("the region layer belongs to Edit mode: leaving Edit, or simulating, goes back to the tables", () => {
    const rid = useEditor.getState().addRegion([{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }])!;
    useEditor.getState().setActiveLayer("regions");
    useEditor.getState().select({ type: "region", id: rid });
    useEditor.getState().setMode("view");
    expect(useEditor.getState().activeLayer).toBe("tables");
    expect(useEditor.getState().selection).toBeNull();

    useEditor.getState().setMode("edit");
    useEditor.getState().setActiveLayer("regions");
    useEditor.getState().setSimulation({ status: "on" });
    expect(useEditor.getState().activeLayer).toBe("tables");
    useEditor.getState().setSimulation({ status: "off" });
  });

  it("a read-only design cannot be put on the region layer at all", () => {
    useEditor.getState().setMode("view");
    useEditor.getState().setActiveLayer("regions");
    expect(useEditor.getState().activeLayer).toBe("tables");
  });

  it("opening a design starts on the tables layer", () => {
    useEditor.getState().setActiveLayer("regions");
    useEditor.getState().load(design(), { latest: 0, changedSinceVersion: false });
    expect(useEditor.getState().activeLayer).toBe("tables");
  });
});

describe("the scenario step spotlight", () => {
  const focus = { scenarioId: "s1", tableId: "t1", rowId: "r1" };

  it("holds only while its own scenario is the selection", () => {
    expect(activeScenarioFocus({ scenarioFocus: focus, selection: { type: "scenario", id: "s1" } })).toEqual(focus);
    // Clicking empty canvas selects nothing — the focus, and with it the dimming, ends.
    expect(activeScenarioFocus({ scenarioFocus: focus, selection: null })).toBeNull();
    // ... as does picking a table on the diagram, or another scenario.
    expect(activeScenarioFocus({ scenarioFocus: focus, selection: { type: "table", id: "t1" } })).toBeNull();
    expect(activeScenarioFocus({ scenarioFocus: focus, selection: { type: "scenario", id: "s2" } })).toBeNull();
    expect(activeScenarioFocus({ scenarioFocus: null, selection: { type: "scenario", id: "s1" } })).toBeNull();
  });

  it("dims the rest whatever the diagram-dimming setting says", () => {
    // The setting governs selecting on the diagram; clicking a step means "show me this one", so it always dims.
    expect(focusDimStrength({ dimOnSelect: false, dimStrength: 0 })).toBeGreaterThan(0);
  });
});
