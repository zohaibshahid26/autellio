// Free-text car search: year, make and model pulled from what a person types, matched to NHTSA's lists.
import { describe, expect, it } from "vitest";
import { findMake, findModel, splitYear } from "@/lib/client/carQuery";

const MAKES = ["FORD", "HONDA", "LAND ROVER", "TOYOTA", "MAZDA"];

describe("free-text car search", () => {
  it("finds the year anywhere in the text, within 1995 to next year", () => {
    expect(splitYear("2020 toyota camry", 2026)).toEqual({ year: 2020, rest: "toyota camry" });
    expect(splitYear("toyota camry 2020", 2026)).toEqual({ year: 2020, rest: "toyota camry" });
    expect(splitYear("toyota camry", 2026).year).toBeNull();
    expect(splitYear("1980 ford", 2026).year).toBeNull();
    expect(splitYear("2031 ford", 2026).year).toBeNull();
  });

  it("finds the make in any position, preferring the longest multi-word make", () => {
    expect(findMake("toyota camry", MAKES)).toEqual({ make: "TOYOTA", remaining: "CAMRY" });
    expect(findMake("camry toyota", MAKES)).toEqual({ make: "TOYOTA", remaining: "CAMRY" });
    expect(findMake("land rover defender", MAKES)).toEqual({ make: "LAND ROVER", remaining: "DEFENDER" });
    expect(findMake("tesla model 3", MAKES)).toBeNull();
  });

  it("matches the model loosely: exact first, then the shortest that starts with it, then contains", () => {
    const toyota = ["CAMRY HYBRID", "CAMRY", "COROLLA", "C-HR"];
    expect(findModel("CAMRY", toyota)).toBe("CAMRY");
    expect(findModel("CAM", toyota)).toBe("CAMRY");
    expect(findModel("chr", toyota)).toBe("C-HR");
    expect(findModel("HYBRID", toyota)).toBe("CAMRY HYBRID");
    expect(findModel("CRV", ["CR-V", "CIVIC"])).toBe("CR-V");
    expect(findModel("", toyota)).toBeNull();
    expect(findModel("PRIUS", toyota)).toBeNull();
  });
});
