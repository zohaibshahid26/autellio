// Code-only quick check (DESIGN §6.19): every number from the deterministic checks, no verdict.
import { describe, expect, it } from "vitest";
import { quickCheck } from "@/lib/client/quickCheck";
import { familyVehicles, listSnapshotVehicles, loadVehicle } from "@/lib/data/snapshots";
import type { VehicleData } from "@/lib/defectMath/types";

function report(key: string) {
  const entry = listSnapshotVehicles().find((v) => v.key === key)!;
  const base = loadVehicle(entry.vehicle)!;
  const others = familyVehicles(entry.vehicle).slice(1).map(loadVehicle).filter((d): d is VehicleData => d !== null);
  return quickCheck(key, base, others);
}

describe("quick check", () => {
  it("lists all 18 bundled vehicles with stable keys", () => {
    const list = listSnapshotVehicles();
    expect(list).toHaveLength(18);
    expect(list.map((v) => v.key)).toContain("HONDA_CIVIC_2019");
    expect(list.map((v) => v.key)).toContain("FORD_ESCAPE_2022");
    expect(list.map((v) => v.key)).toContain("HONDA_CR_V_2018");
  });

  it("matches the recorded investigation's checks for the preset part (same code, same data)", () => {
    const r = report("FORD_ESCAPE_2022");
    const fuel = r.parts.find((p) => p.group === "FUEL")!;
    expect(fuel.complaints).toBe(90);
    expect(fuel.answers.map((a) => a.answer)).toEqual(["Yes", "Complaints continue", "Lasting"]);
    expect(fuel.related[0]).toMatchObject({ vehicle: "2022 Ford Escape", base: true });
    expect(r.parts[0].group).toBe("FUEL"); // largest first
  });

  it("covers every part with complaints except 'other', each with three answers and no verdict field", () => {
    const r = report("HONDA_CR_V_2018");
    expect(r.parts.length).toBeGreaterThan(5);
    for (const p of r.parts) {
      expect(p.group).not.toBe("OTHER");
      expect(p.answers).toHaveLength(3);
      expect(p.complaints).toBeGreaterThan(0);
    }
    expect(JSON.stringify(r)).not.toMatch(/WARRANTS_ENGINEERING_REVIEW|INSUFFICIENT_EVIDENCE|"WATCH"/);
    const engine = r.parts.find((p) => p.group === "ENGINE")!;
    expect(engine.answers[0].answer).toBe("No");
  });
});
