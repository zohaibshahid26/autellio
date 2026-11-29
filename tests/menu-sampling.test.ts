import { describe, expect, it } from "vitest";
import { buildPivotMenu, yearsNamed } from "@/lib/defectMath/menu";
import { batches, selectSample } from "@/lib/defectMath/sampling";
import type { VehicleRef } from "@/lib/nhtsa/types";
import { complaint, recall, series, vehicle } from "./helpers/fixtures";

const siblings = [
  { base: { make: "FORD", model: "ESCAPE" }, sibling: { make: "FORD", model: "BRONCO SPORT" }, evidence: "Named together in recall summaries 21V922000" },
];

describe("pivot menu", () => {
  it("parses year ranges and single years from recall summaries", () => {
    expect([...yearsNamed("recalling certain 2021-2022 Bronco Sport and 2020 Escape")].sort()).toEqual([2020, 2021, 2022]);
  });

  it("orders RECALL_NAMED > adjacent ±1 > sibling > adjacent ±2 and assigns P1…", () => {
    const fuelRecall = { ...recall("22V859000", "2022-11-01"), summary: "Ford is recalling certain 2022 Bronco Sport and Escape vehicles." };
    const base = vehicle(2022, [], [fuelRecall]);
    const available = new Set(["FORD_ESCAPE_2020", "FORD_ESCAPE_2021", "FORD_ESCAPE_2023", "FORD_ESCAPE_2024", "FORD_BRONCO SPORT_2022"]);
    const has = (v: VehicleRef) => available.has(`${v.make}_${v.model}_${v.modelYear}`);
    const menu = buildPivotMenu(base, "FUEL", has, siblings);
    expect(menu.map((m) => [m.optionId, m.type, m.vehicle.model, m.vehicle.modelYear])).toEqual([
      ["P1", "RECALL_NAMED", "BRONCO SPORT", 2022],
      ["P2", "ADJ_YEAR", "ESCAPE", 2021],
      ["P3", "ADJ_YEAR", "ESCAPE", 2023],
      ["P4", "ADJ_YEAR", "ESCAPE", 2020],
      ["P5", "ADJ_YEAR", "ESCAPE", 2024],
    ]);
    expect(menu[0].why).toContain("22V859000");
  });

  it("only offers vehicles that have data, and caps the menu size", () => {
    const base = vehicle(2022, []);
    expect(buildPivotMenu(base, "FUEL", () => false, siblings)).toEqual([]);
    expect(buildPivotMenu(base, "FUEL", () => true, siblings, 2)).toHaveLength(2);
  });
});

describe("narrative sampling", () => {
  const remedy = "2022-03-01";
  const data = vehicle(2022, [
    ...series(5, "2022-01-01", 5), // before remedy
    ...series(5, "2022-04-01", 5).map((c) => ({ ...c, narrative: "After the recall repair was done it stalled again." })),
    ...series(5, "2022-06-01", 5),
    complaint("2022-02-01", ["FUEL"], { crash: true, injuries: 1 }),
  ]);

  it("post_remedy picks only complaints after the remedy date, recall-repair mentions first", () => {
    const s = selectSample(data, "FUEL", "post_remedy", 6, remedy);
    expect(s.every((c) => (c.filedDate ?? "") > remedy)).toBe(true);
    expect(s.slice(0, 5).every((c) => c.narrative.includes("recall repair"))).toBe(true);
  });

  it("severity puts incident complaints first", () => {
    expect(selectSample(data, "FUEL", "severity", 3, null)[0].crash).toBe(true);
  });

  it("tops up from recent complaints when the strategy pool is small, and honors exclusions", () => {
    const s = selectSample(data, "FUEL", "severity", 4, null);
    expect(s).toHaveLength(4);
    const ex = new Set(s.map((c) => c.odi));
    expect(selectSample(data, "FUEL", "recent", 16, null, ex).some((c) => ex.has(c.odi))).toBe(false);
  });

  it("is deterministic", () => {
    expect(selectSample(data, "FUEL", "recent", 8, null)).toEqual(selectSample(data, "FUEL", "recent", 8, null));
  });

  it("splits into batches", () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
