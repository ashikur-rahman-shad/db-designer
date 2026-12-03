import { describe, expect, it } from "vitest";
import { friendlyName, nameLabel, nameParts } from "./friendlyNames";

describe("friendlyName", () => {
  it("reads underscores and hyphens as spaces", () => {
    expect(friendlyName("customer_type")).toBe("customer type");
    expect(friendlyName("full-cif_effective_date")).toBe("full cif effective date");
    expect(friendlyName("customer__type")).toBe("customer type");
    expect(friendlyName("_leading_and_trailing_")).toBe("leading and trailing");
  });

  it("leaves a name that is already friendly alone", () => {
    expect(friendlyName("status")).toBe("status");
    expect(friendlyName("Date of birth")).toBe("Date of birth");
  });

  it("never turns a name into nothing", () => {
    expect(friendlyName("_")).toBe("_");
    expect(friendlyName("___")).toBe("___");
  });

  it("nameLabel is the identity while the setting is off", () => {
    expect(nameLabel(false)("customer_type")).toBe("customer_type");
    expect(nameLabel(true)("customer_type")).toBe("customer type");
  });
});

describe("nameParts: where a column name may be wrapped", () => {
  it("breaks at the seams, keeping the separator with the part before it", () => {
    expect(nameParts("duplicate_check_reference")).toEqual(["duplicate_", "check_", "reference"]);
    expect(nameParts("sub-sector")).toEqual(["sub-", "sector"]);
    expect(nameParts("schema.table")).toEqual(["schema.", "table"]);
    expect(nameParts("hasSanctionMatch")).toEqual(["has", "Sanction", "Match"]);
  });

  it("never splits a plain word: there is nowhere sensible to break it", () => {
    expect(nameParts("status")).toEqual(["status"]);
    expect(nameParts("match")).toEqual(["match"]);
  });

  it("leaves friendly names to wrap at their spaces", () => {
    // "has sanction match" already has three places to wrap; the parts carry no extra ones.
    expect(nameParts(friendlyName("has_sanction_match"))).toEqual(["has sanction match"]);
  });

  it("rejoins to exactly the original name", () => {
    for (const n of ["duplicate_check_reference", "sub-sector", "hasSanctionMatch", "a_1.b:c/d", "plain"]) {
      expect(nameParts(n).join("")).toBe(n);
    }
  });
});
