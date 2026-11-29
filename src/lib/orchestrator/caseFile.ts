/** Case-file helpers: buyer summary templates (DATA_AND_SAFETY §4, code-filled, never LLM). */
import type { Verdict } from "../config";
import type { CheckResult } from "../events/types";
import { COMPONENT_GROUP_NAMES, type ComponentGroup } from "../ingest/components";
import type { VehicleRef } from "../nhtsa/types";
import { vehicleLabel } from "../defectMath/types";

const CHECK_PHRASES = {
  A: "falls outside existing recall coverage",
  B: "continues after the recall remedy",
  C: "has been building steadily over time",
} as const;

export function checksPhrase(checks: Pick<CheckResult, "check" | "flagged">[]): string {
  const parts = (["A", "B", "C"] as const)
    .filter((id) => checks.some((c) => c.check === id && c.flagged))
    .map((id) => CHECK_PHRASES[id]);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function buyerSummary(verdict: Verdict, vehicle: VehicleRef, group: ComponentGroup, checks: Pick<CheckResult, "check" | "flagged">[]): string {
  const g = COMPONENT_GROUP_NAMES[group].toLowerCase();
  const v = vehicleLabel(vehicle); // "{year} {Make} {Model}"
  const phrase = checksPhrase(checks);
  if (verdict === "WARRANTS_ENGINEERING_REVIEW" && phrase) {
    return `Public complaints about the ${g} on the ${v} show a pattern that ${phrase}. Check whether this vehicle's recalls were completed before buying.`;
  }
  if (verdict === "WATCH" && phrase) {
    return `Some public complaints about the ${g} on the ${v} show a pattern that ${phrase}, but the evidence is uncertain.`;
  }
  return `Public complaint data about the ${g} on the ${v} isn't enough to draw a conclusion.`;
}
