import { describe, expect, it } from "vitest";
import {
  COMPONENT_GROUPS,
  COMPONENT_GROUP_NAMES,
  COMPONENT_LABEL_TABLE,
  mapComplaintComponents,
  mapRecallComponent,
  splitComplaintComponents,
} from "@/lib/ingest/components";

describe("components: splitting on commas not followed by a space", () => {
  it('keeps "FUEL SYSTEM, GASOLINE" intact', () => {
    expect(splitComplaintComponents("FUEL SYSTEM, GASOLINE,ENGINE")).toEqual(["FUEL SYSTEM, GASOLINE", "ENGINE"]);
  });

  it("splits the observed live format", () => {
    expect(splitComplaintComponents("POWER TRAIN,UNKNOWN OR OTHER,FUEL/PROPULSION SYSTEM")).toEqual([
      "POWER TRAIN",
      "UNKNOWN OR OTHER",
      "FUEL/PROPULSION SYSTEM",
    ]);
  });

  it("keeps two comma-containing labels in one string", () => {
    expect(splitComplaintComponents("SERVICE BRAKES, HYDRAULIC,FUEL SYSTEM, GASOLINE")).toEqual([
      "SERVICE BRAKES, HYDRAULIC",
      "FUEL SYSTEM, GASOLINE",
    ]);
  });

  it("trims, uppercases, and drops empty labels", () => {
    expect(splitComplaintComponents(" engine ,,steering")).toEqual(["ENGINE", "STEERING"]);
    expect(splitComplaintComponents("")).toEqual([]);
    expect(splitComplaintComponents(undefined)).toEqual([]);
  });
});

describe("components: the lookup table has exactly 18 groups", () => {
  it("defines 18 groups with plain-English names", () => {
    expect(COMPONENT_GROUPS).toHaveLength(18);
    expect(Object.keys(COMPONENT_GROUP_NAMES)).toHaveLength(18);
  });

  it("every group except OTHER-only ones is reachable from the table", () => {
    const reachable = new Set(Object.values(COMPONENT_LABEL_TABLE));
    for (const g of COMPONENT_GROUPS) expect(reachable.has(g)).toBe(true);
  });
});

describe("components: one test per table row", () => {
  it.each(Object.entries(COMPONENT_LABEL_TABLE))("complaint label %j → %s", (label, group) => {
    const m = mapComplaintComponents(label);
    expect(m.groups).toEqual([group]);
    expect(m.unmapped).toEqual([]);
  });

  it.each(Object.entries(COMPONENT_LABEL_TABLE))("recall first segment %j → %s", (label, group) => {
    expect(mapRecallComponent(`${label}:SUB:PART`).groups).toEqual([group]);
  });
});

describe("components: unmapped labels go to OTHER and are counted", () => {
  it("maps an unknown complaint label to OTHER and reports it", () => {
    const m = mapComplaintComponents("ENGINE,FLUX CAPACITOR");
    expect(m.groups).toEqual(["ENGINE", "OTHER"]);
    expect(m.unmapped).toEqual(["FLUX CAPACITOR"]);
  });

  it("maps an unknown recall segment to OTHER and reports it", () => {
    const m = mapRecallComponent("HOVER SYSTEM:THRUSTERS");
    expect(m.groups).toEqual(["OTHER"]);
    expect(m.unmapped).toEqual(["HOVER SYSTEM"]);
  });

  it("a complaint with several labels counts once per group", () => {
    const m = mapComplaintComponents("FUEL SYSTEM, GASOLINE,FUEL/PROPULSION SYSTEM,ENGINE");
    expect(m.groups).toEqual(["FUEL", "ENGINE"]);
  });

  it("recall mapping uses only the segment before the first colon", () => {
    expect(mapRecallComponent("SERVICE BRAKES, HYDRAULIC:FOUNDATION COMPONENTS:DISC:CALIPER").groups).toEqual([
      "BRAKES",
    ]);
    expect(mapRecallComponent("ELECTRICAL SYSTEM:PROPULSION SYSTEM:TRACTION BATTERY").groups).toEqual([
      "ELECTRICAL",
    ]);
  });

  it("empty components map to OTHER without an unmapped entry", () => {
    expect(mapComplaintComponents("")).toEqual({ groups: ["OTHER"], labels: [], unmapped: [] });
  });
});
