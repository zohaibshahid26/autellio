// Synthetic investigation scenario ("synthetic": true): a 2022 base vehicle with a
// fuel recall, post-remedy recurrence complaints, two recall-named pivots, and an
// uncovered adjacent year. No real NHTSA data.
import type { AutellioEvent } from "@/lib/events/types";
import type { VehicleData } from "@/lib/defectMath/types";
import { vehicleKey, type VehicleRef } from "@/lib/nhtsa/types";
import type { RunDeps } from "@/lib/orchestrator/run";
import type { LlmPort } from "@/lib/agents/port";
import { recall, series } from "./fixtures";

export const BASE: VehicleRef = { make: "FORD", model: "ESCAPE", modelYear: 2022 };
const RECURRENCE = "The recall repair was done at the dealer but the engine stalled again on the highway.";
const PLAIN = "Strong fuel smell while driving in town today near the store.";

function withText(cs: ReturnType<typeof series>, text: string) {
  return cs.map((c) => ({ ...c, narrative: text }));
}

export function scenario(extraBaseComplaints: VehicleData["complaints"] = []): Map<string, VehicleData> {
  const fuelRecall = (campaign: string, date: string) => ({
    ...recall(campaign, date, ["FUEL"]),
    summary: "Ford is recalling certain 2021-2022 Escape and 2022 Bronco Sport vehicles. The fuel injector may crack.",
  });
  const base: VehicleData = {
    vehicle: BASE,
    recalls: [fuelRecall("22V000010", "2022-01-01")],
    complaints: [
      ...withText(series(5, "2021-11-01", 9), PLAIN),
      ...withText(series(20, "2022-03-15", 23), RECURRENCE), // after remedy 2022-03-02, spread across many months
      ...withText(series(10, "2022-04-02", 31), PLAIN),
      ...extraBaseComplaints,
    ],
  };
  const y2021: VehicleData = { vehicle: { ...BASE, modelYear: 2021 }, recalls: [fuelRecall("22V000010", "2022-01-01")], complaints: withText(series(12, "2021-03-01", 30), RECURRENCE) };
  const y2023: VehicleData = { vehicle: { ...BASE, modelYear: 2023 }, recalls: [], complaints: withText(series(15, "2023-01-10", 20), PLAIN) };
  const bronco: VehicleData = { vehicle: { make: "FORD", model: "BRONCO SPORT", modelYear: 2022 }, recalls: [fuelRecall("22V000010", "2022-01-01")], complaints: withText(series(8, "2022-02-01", 30), PLAIN) };
  return new Map([base, y2021, y2023, bronco].map((d) => [vehicleKey(d.vehicle), d]));
}

export const SIBLINGS = [
  { base: { make: "FORD", model: "ESCAPE" }, sibling: { make: "FORD", model: "BRONCO SPORT" }, evidence: "Named together in recall summaries 22V000010" },
];

export function makeDeps(llm: LlmPort, over: Partial<RunDeps> = {}, data = scenario()) {
  const events: AutellioEvent[] = [];
  let tick = 0;
  const deps: RunDeps = {
    llm,
    loadVehicle: (v) => data.get(vehicleKey(v)) ?? null,
    hasVehicle: (v) => data.has(vehicleKey(v)),
    siblings: SIBLINGS,
    isLiveEnabled: () => true,
    emit: (e) => events.push(e),
    dataSnapshotDate: "2026-11-28",
    caseIdPrefix: "test",
    stamp: "20261128120000",
    runId: "run-test",
    clock: () => (tick += 7),
    ...over,
  };
  return { deps, events };
}

export function ofType<T extends AutellioEvent["type"]>(events: AutellioEvent[], type: T) {
  return events.filter((e): e is Extract<AutellioEvent, { type: T }> => e.type === type);
}
