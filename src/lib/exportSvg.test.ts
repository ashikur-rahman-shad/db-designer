import { describe, expect, it } from "vitest";
import { newColumn, newRelationship, newTable } from "@/domain/factory";
import type { DesignData } from "@/domain/types";
import { buildSvg } from "./exportSvg";

function design(): DesignData {
  const pk = newColumn({ name: "id", primaryKey: true, dataType: "int" });
  const fk = newColumn({ name: "owner_id", dataType: "int", description: "Who <owns> this & more", enumValues: "a,b" });
  const parent = newTable({ name: "owner", x: 400, y: 100, items: [pk] });
  const child = newTable({ name: "item", x: 0, y: 0, items: [newColumn({ name: "id", primaryKey: true }), fk] });
  const rel = newRelationship({ fromTableId: child.id, fromColumnId: fk.id, toTableId: parent.id, toColumnId: pk.id, label: "owns" });
  return { tableGroups: [], tables: [child, parent], relationships: [rel], regions: [], scenarios: [], scenarioGroups: [] };
}

describe("buildSvg", () => {
  it("returns null for an empty design", () => {
    expect(buildSvg({ ...design(), tables: [], relationships: [] })).toBeNull();
  });
  it("draws regions behind the tables, in the same solid colours the canvas shows", () => {
    const d = design();
    d.regions = [{
      id: "r1", label: "Billing", description: "invoices", showDescription: true, color: "#10b981",
      points: [{ x: -40, y: -40 }, { x: 600, y: -40 }, { x: 600, y: 400 }, { x: -40, y: 400 }],
      fillOpacity: 0.2, strokeOpacity: 0.8, strokeWidth: 3, labelPos: null,
    }];
    const svg = buildSvg(d)!;
    const path = svg.indexOf('d="M -40 -40');
    expect(path).toBeGreaterThan(-1);
    // Behind everything: the region's path comes before the first table rectangle.
    expect(path).toBeLessThan(svg.indexOf("owner_id"));
    // Plain hex colours: the same paint the canvas uses for a finished region, so the two look identical, and no
    // importer has to honour an opacity attribute.
    expect(svg).toContain('fill="#cff1e6"');
    expect(svg).toContain('stroke="#40c79a"');
    expect(svg).not.toMatch(/fill-opacity|stroke-opacity|rgba\(/);
    expect(svg).toContain(">Billing<");
    expect(svg).toContain(">invoices<");
    // The label is centred in the region while it has no placement of its own, in the big region type ...
    expect(svg).toMatch(/<text x="280"[^>]*font-size="28"[^>]*>Billing</);
    // ... and a region showing its description puts the two in a box.
    expect(svg).toMatch(/<rect [^>]*rx="8"[^>]*stroke-width="1.5"\/>/);
  });

  it("puts a region's label where the canvas puts it: along the outline, clear of it", () => {
    const d = design();
    d.regions = [{
      id: "r1", label: "Billing", description: "", showDescription: false, color: "#10b981",
      points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 200 }, { x: 0, y: 200 }],
      fillOpacity: 0.2, strokeOpacity: 0.8, strokeWidth: 2,
      // Half way along the top edge, held outside the region.
      labelPos: { side: "outside", distance: 200 },
    }];
    const svg = buildSvg(d)!;
    // Above the top edge; an inside label, which is simply where it was put, is lower down (the viewBox shifts, so
    // the two renderings are compared rather than read in absolute coordinates).
    const inside = buildSvg({ ...d, regions: [{ ...d.regions[0], labelPos: { side: "inside", dx: 0, dy: 0 } }] })!;
    const yOf = (text: string) => Number(/<text x="[\d.]+" y="([-\d.]+)"[^>]*>Billing</.exec(text)![1]);
    expect(yOf(svg)).toBeLessThan(yOf(inside));
  });

  it("a design with only regions still exports", () => {
    const d = design();
    const svg = buildSvg({ ...d, tables: [], relationships: [], regions: [{ id: "r1", label: "", description: "", showDescription: false, color: "#10b981", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], fillOpacity: 0.2, strokeOpacity: 0.8, strokeWidth: 2, labelPos: null }] });
    expect(svg).toContain('d="M 0 0 L 10 0 L 10 10 Z"');
  });

  it("is native SVG that importers can read", () => {
    const svg = buildSvg(design())!;
    expect(svg).not.toMatch(/foreignObject|<style|@font-face|data:|xhtml/);
    expect(svg).toContain("owner_id");
    expect(svg).toContain("Who &lt;owns&gt; this &amp; more");
    expect(svg).toContain(">owns<");
  });
});
