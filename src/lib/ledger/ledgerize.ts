/**
 * Turn deterministic results into ledger entries (the "evidence ledger builder").
 * Every number an agent or a user sees is created here, by code.
 */
import { COMPONENT_GROUP_NAMES, type ComponentGroup } from "../ingest/components";
import { complaintsInGroup, groupOverview, incidentCounts } from "../defectMath/incidents";
import { vehicleLabel, type CheckOutcome, type VehicleData } from "../defectMath/types";
import type { CheckResult } from "../events/types";
import { vehicleKey } from "../nhtsa/types";
import { Ledger, campaignSources, odiSources } from "./ledger";

const PRODUCER = { A: "defectMath.scope", B: "defectMath.postRemedy", C: "defectMath.signalShape" } as const;

const NUMBER_LABELS: Record<"A" | "B" | "C", Record<string, string>> = {
  A: {
    vehiclesExamined: "Vehicles examined for recall coverage",
    vehiclesCovered: "Examined vehicles with a recall for this component",
    vehiclesWithGap: "Examined vehicles outside recall coverage",
    largestGapComplaints: "Complaints outside recall coverage (largest gap)",
  },
  B: {
    recallsInGroup: "Recalls for this component",
    filedAfterRemedy: "Complaints filed after the estimated remedy date",
    afterRemedyMentioningRepair: "Complaints after the remedy date that mention a recall repair",
    verifiedRecurrenceQuotes: "Complaints with a verified quote that the problem returned after repair",
  },
  C: {
    complaintsWithDate: "Complaints with a filing date",
    activeMonths: "Months with at least one complaint",
    activeQuarters: "Calendar quarters with at least one complaint",
    busiestWindowComplaints: "Complaints in the busiest 6-week window",
  },
};

/** Numbers whose sources are the check's ODI evidence (others cite campaigns or nothing). */
const ODI_BACKED = new Set(["largestGapComplaints", "afterRemedyMentioningRepair", "verifiedRecurrenceQuotes", "busiestWindowComplaints"]);

export interface OverviewRowRefs {
  group: ComponentGroup;
  complaints: number;
  recalls: number;
  complaintsRef: string;
  recallsRef: string;
}

export function ledgerizeOverview(data: VehicleData, ledger: Ledger): OverviewRowRefs[] {
  const v = vehicleLabel(data.vehicle);
  return groupOverview(data).map((row) => ({
    group: row.group,
    complaints: row.complaints,
    recalls: row.recalls,
    complaintsRef: ledger.add({
      kind: "count",
      label: `${COMPONENT_GROUP_NAMES[row.group]} complaints, ${v}`,
      value: row.complaints,
      sources: odiSources(complaintsInGroup(data.complaints, row.group).map((c) => c.odi)),
      producedBy: "defectMath.incidents",
      vehicle: data.vehicle,
      group: row.group,
    }),
    recallsRef: ledger.add({
      kind: "count",
      label: `${COMPONENT_GROUP_NAMES[row.group]} recalls, ${v}`,
      value: row.recalls,
      sources: campaignSources(row.campaigns),
      producedBy: "defectMath.incidents",
      vehicle: data.vehicle,
      group: row.group,
    }),
  }));
}

export function ledgerizeIncidents(data: VehicleData, group: ComponentGroup, ledger: Ledger): Record<string, string> {
  const inGroup = complaintsInGroup(data.complaints, group);
  const counts = incidentCounts(inGroup);
  const v = vehicleLabel(data.vehicle);
  const name = COMPONENT_GROUP_NAMES[group];
  const odisWhere = (pred: (c: (typeof inGroup)[number]) => boolean) => odiSources(inGroup.filter(pred).map((c) => c.odi));
  return {
    crash: ledger.add({ kind: "count", label: `${name} complaints mentioning a crash, ${v}`, value: counts.crash, sources: odisWhere((c) => c.crash), producedBy: "defectMath.incidents", vehicle: data.vehicle }),
    fire: ledger.add({ kind: "count", label: `${name} complaints mentioning a fire, ${v}`, value: counts.fire, sources: odisWhere((c) => c.fire), producedBy: "defectMath.incidents", vehicle: data.vehicle }),
    injuries: ledger.add({ kind: "count", label: `Injuries reported in ${name.toLowerCase()} complaints, ${v}`, value: counts.injuries, sources: odisWhere((c) => c.injuries > 0), producedBy: "defectMath.incidents", vehicle: data.vehicle }),
    deaths: ledger.add({ kind: "count", label: `Deaths reported in ${name.toLowerCase()} complaints, ${v}`, value: counts.deaths, sources: odisWhere((c) => c.deaths > 0), producedBy: "defectMath.incidents", vehicle: data.vehicle }),
  };
}

/** `note` marks when an entry was computed, e.g. "round 1, base vehicle only". */
export function ledgerizeCheck(outcome: CheckOutcome, ledger: Ledger, note?: string): CheckResult {
  const v = vehicleLabel(outcome.vehicle) + (note ? ` (${note})` : "");
  const refs: string[] = [];
  const common = { producedBy: PRODUCER[outcome.check], check: outcome.check, vehicle: outcome.vehicle } as const;

  for (const [key, value] of Object.entries(outcome.numbers)) {
    const label = NUMBER_LABELS[outcome.check][key] ?? key;
    refs.push(
      ledger.add({
        ...common,
        kind: "count",
        label: `${label}, ${v}`,
        value,
        sources: ODI_BACKED.has(key) ? odiSources(outcome.evidence.odis) : campaignSources(outcome.evidence.campaigns),
      }),
    );
  }
  for (const [key, value] of Object.entries(outcome.thresholds)) {
    refs.push(ledger.add({ ...common, kind: "threshold", label: `Threshold ${key}`, value, sources: [] }));
  }
  const d = outcome.detail as Record<string, unknown>;
  if (outcome.check === "B" && typeof d.topRemedyAvailableDate === "string") {
    refs.push(
      ledger.add({
        ...common,
        kind: "date",
        label: `Estimated remedy-available date for ${String(d.topCampaign)}, ${v}`,
        value: d.topRemedyAvailableDate,
        sources: campaignSources([String(d.topCampaign)]),
      }),
    );
  }
  if (outcome.check === "C" && typeof d.busiestWindowStart === "string") {
    refs.push(
      ledger.add({ ...common, kind: "date", label: `Start of the busiest 6-week window, ${v}`, value: d.busiestWindowStart, sources: [] }),
    );
  }

  return {
    id: `${outcome.check}:${vehicleKey(outcome.vehicle)}`,
    check: outcome.check,
    vehicle: outcome.vehicle,
    group: outcome.group,
    flagged: outcome.flagged,
    label: outcome.label,
    numbers: outcome.numbers,
    thresholds: outcome.thresholds,
    ledgerRefs: refs,
    detail: outcome.detail,
  };
}

export function ledgerizeQuote(odi: string, quote: string, vehicle: VehicleData["vehicle"], ledger: Ledger): string {
  return ledger.add({
    kind: "quote",
    label: `Owner's words (verified quote), ODI ${odi}`,
    value: quote,
    sources: odiSources([odi]),
    producedBy: "reader+gate.G3",
    check: "B",
    vehicle,
  });
}
