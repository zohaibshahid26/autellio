/**
 * Check A: recall coverage (SPEC §7.2 A). Year/vehicle/group level only.
 *
 * A1 (scope gap): an examined vehicle has no recall for the focus group yet has
 *     ≥ SCOPE_MIN_COMPLAINTS complaints in it, while another examined vehicle
 *     (adjacent year or sibling) does have a recall for that group.
 * A2 (no recall at all): no examined vehicle has any recall for the group, yet
 *     the base vehicle has ≥ SCOPE_NO_RECALL_MIN complaints in it.
 */
import { THRESHOLDS } from "../config";
import type { ComponentGroup } from "../ingest/components";
import { complaintsInGroup, recallsInGroup } from "./incidents";
import { vehicleLabel, type CheckOutcome, type VehicleData } from "./types";

export interface ScopeRow {
  vehicle: string;
  modelYear: number;
  model: string;
  covered: boolean;
  complaints: number;
  campaigns: string[];
}

export function checkScope(
  base: VehicleData,
  others: VehicleData[],
  group: ComponentGroup,
  th: { minComplaints: number; noRecallMin: number } = {
    minComplaints: THRESHOLDS.SCOPE_MIN_COMPLAINTS,
    noRecallMin: THRESHOLDS.SCOPE_NO_RECALL_MIN,
  },
): CheckOutcome {
  const all = [base, ...others];
  const rows: ScopeRow[] = all.map((d) => {
    const recalls = recallsInGroup(d.recalls, group);
    return {
      vehicle: vehicleLabel(d.vehicle),
      modelYear: d.vehicle.modelYear,
      model: d.vehicle.model,
      covered: recalls.length > 0,
      complaints: complaintsInGroup(d.complaints, group).length,
      campaigns: recalls.map((r) => r.campaign),
    };
  });

  const coveredCount = rows.filter((r) => r.covered).length;
  const gaps = rows
    .map((r, i) => ({ r, d: all[i] }))
    .filter(({ r }) => coveredCount > 0 && !r.covered && r.complaints >= th.minComplaints)
    .sort((a, b) => b.r.complaints - a.r.complaints);
  const baseComplaints = rows[0].complaints;
  const noRecallAtAll = coveredCount === 0 && baseComplaints >= th.noRecallMin;

  let label: string;
  let gapOdis: string[] = [];
  if (gaps.length > 0) {
    const g = gaps[0];
    label = g.d === base ? "Base vehicle outside recall coverage" : `Uncovered: ${g.r.vehicle}`;
    gapOdis = gaps.flatMap(({ d }) => complaintsInGroup(d.complaints, group).map((c) => c.odi));
  } else if (noRecallAtAll) {
    label = "No recall covers this component";
    gapOdis = complaintsInGroup(base.complaints, group).map((c) => c.odi);
  } else if (coveredCount === 0) {
    label = "No recall for this component in examined vehicles";
  } else if (others.length === 0) {
    label = "Only the base vehicle examined";
  } else {
    label = "No coverage gap found";
  }

  return {
    check: "A",
    vehicle: base.vehicle,
    group,
    flagged: gaps.length > 0 || noRecallAtAll,
    label,
    numbers: {
      vehiclesExamined: rows.length,
      vehiclesCovered: coveredCount,
      vehiclesWithGap: gaps.length,
      largestGapComplaints: gaps[0]?.r.complaints ?? (noRecallAtAll ? baseComplaints : 0),
    },
    thresholds: { SCOPE_MIN_COMPLAINTS: th.minComplaints, SCOPE_NO_RECALL_MIN: th.noRecallMin },
    evidence: { odis: gapOdis, campaigns: [...new Set(rows.flatMap((r) => r.campaigns))] },
    detail: { rows, rule: gaps.length > 0 ? "A1_GAP" : noRecallAtAll ? "A2_NO_RECALL" : "NONE" },
  };
}
