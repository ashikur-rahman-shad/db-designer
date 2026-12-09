import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, newColumn, newTable, normalizeDesignData } from "./factory";
import { layoutTable } from "./layout";
import { exportSql } from "@/lib/sql/export";
import { parseSql } from "@/lib/sql/import";
import { buildDataDictionary } from "@/lib/dataDictionary";

const opts = { ...DEFAULT_SETTINGS, showDescriptions: true };
const table = () => newTable({ name: "orders", shortDescription: "Customer orders", description: "One row per order.\nPaid orders are never deleted.", items: [newColumn({ name: "id" })] });
const desc = (t: ReturnType<typeof table>, detail: boolean) => {
  const r = layoutTable(t, { ...opts, detail }).rows.find((x) => x.type === "tabledesc");
  return r && r.type === "tabledesc" ? { short: r.lines.join(" "), long: r.longLines.join(" ") } : null;
};

describe("table short / detailed descriptions", () => {
  it("older designs: the existing description becomes the detailed one, the short one starts empty", () => {
    const d = normalizeDesignData({ tables: [{ id: "t", name: "x", description: "old text" } as never] });
    expect(d.tables[0].description).toBe("old text");
    expect(d.tables[0].shortDescription).toBe("");
  });

  it("the diagram shows only the short description; the table view shows both", () => {
    expect(desc(table(), false)).toEqual({ short: "Customer orders", long: "" });
    expect(desc(table(), true)).toEqual({ short: "Customer orders", long: "One row per order. Paid orders are never deleted." });
    // Only a detailed one: nothing on the diagram, the detailed one in the table view.
    expect(desc({ ...table(), shortDescription: "" }, false)).toBeNull();
    expect(desc({ ...table(), shortDescription: "" }, true)).toEqual({ short: "", long: "One row per order. Paid orders are never deleted." });
  });

  it("SQL export / import keeps both (short as -- @table.short)", () => {
    const meta = { name: "x", shortDescription: "", longDescription: "" };
    const data = normalizeDesignData({ tables: [table()] });
    const sql = exportSql(meta, data);
    expect(sql).toContain("-- @table.short: Customer orders");
    const back = parseSql(sql).data.tables[0];
    expect(back.shortDescription).toBe("Customer orders");
    expect(back.description).toBe("One row per order.\nPaid orders are never deleted.");
  });

  it("data dictionary: the short one in the overview, both in the table's section", () => {
    const md = buildDataDictionary({ name: "x", shortDescription: "", longDescription: "" }, normalizeDesignData({ tables: [table()] })).markdown;
    expect(md).toContain("| Customer orders |");
    expect(md).toContain("> Customer orders\n\nOne row per order.");
  });
});
