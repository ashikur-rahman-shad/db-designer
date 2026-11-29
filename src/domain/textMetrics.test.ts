import { describe, expect, it } from "vitest";
import { textWidth, wrapText } from "./textMetrics";

describe("wrapText", () => {
  const W = textWidth("uq_institution_owner_inst_custom", 10);

  it("breaks a too-long identifier after an underscore, not mid-word", () => {
    const lines = wrapText("unique uq_institution_owner_inst_customer_id_owner_customer_id", W, 10);
    expect(lines[0]).toBe("unique");
    expect(lines.slice(1).join("")).toBe("uq_institution_owner_inst_customer_id_owner_customer_id");
    for (const l of lines.slice(1, -1)) expect(l.endsWith("_")).toBe(true);
  });

  it("breaks after dots, hyphens and slashes too", () => {
    const narrow = textWidth("schema.customer", 10);
    expect(wrapText("schema.customer.address-line/primary", narrow, 10).every((l, i, a) => i === a.length - 1 || /[./-]$/.test(l))).toBe(true);
  });

  it("falls back to character breaks for a word without separators", () => {
    const lines = wrapText("a".repeat(80), textWidth("a".repeat(20), 10), 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe("a".repeat(80));
  });

  it("keeps short words whole", () => {
    expect(wrapText("Customer the address belongs to", 1000, 10)).toEqual(["Customer the address belongs to"]);
  });
});
