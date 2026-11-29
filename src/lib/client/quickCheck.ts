/**
 * Code-only quick check (DESIGN §6.19): the three checks for every part of one car, computed from its
 * snapshot and its related cars' snapshots. No model calls and no network, so it is free and instant.
 * There is deliberately no verdict here: a verdict needs the agents and the second opinion (SPEC §7.4).
 * Pure: the caller passes loaded data, so this is unit-tested and safe to run at build time.
 */
import { checkPostRemedy } from "../defectMath/postRemedy";
import { checkScope } from "../defectMath/scope";
import { checkSignalShape } from "../defectMath/signalShape";
import { complaintsInGroup, groupOverview, recallsInGroup } from "../defectMath/incidents";
import { vehicleLabel, type VehicleData } from "../defectMath/types";
import { COMPONENT_GROUP_NAMES, type ComponentGroup } from "../ingest/components";
import { answersFor, type PlainAnswer } from "./plainAnswers";

export interface QuickPart {
  group: ComponentGroup;
  name: string;
  complaints: number;
  recalls: number;
  crash: number;
  fire: number;
  injuries: number;
  deaths: number;
  answers: PlainAnswer[];
  related: { vehicle: string; complaints: number; covered: boolean; base: boolean }[];
  recallList: { campaign: string; reported: string | null; summary: string }[];
}

export interface QuickReport {
  key: string;
  vehicle: string;
  totalComplaints: number;
  totalRecalls: number;
  comparedWith: string[];
  parts: QuickPart[];
}

const clip = (s: string, max = 280) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function quickCheck(key: string, base: VehicleData, others: VehicleData[]): QuickReport {
  const parts: QuickPart[] = groupOverview(base)
    .filter((r) => r.group !== "OTHER" && r.complaints > 0)
    .map((r) => {
      const group = r.group;
      const a = checkScope(base, others, group);
      const b = checkPostRemedy(base, group, null);
      const c = checkSignalShape(base, group);
      const rows = (a.detail.rows as { vehicle: string; complaints: number; covered: boolean }[] | undefined) ?? [];
      return {
        group,
        name: COMPONENT_GROUP_NAMES[group],
        complaints: complaintsInGroup(base.complaints, group).length,
        recalls: recallsInGroup(base.recalls, group).length,
        crash: r.crash,
        fire: r.fire,
        injuries: r.injuries,
        deaths: r.deaths,
        answers: answersFor({ A: a, B: b, C: c }, COMPONENT_GROUP_NAMES[group].toLowerCase()),
        related: rows.map((row, i) => ({ vehicle: row.vehicle, complaints: row.complaints, covered: row.covered, base: i === 0 })),
        recallList: recallsInGroup(base.recalls, group).map((rc) => ({ campaign: rc.campaign, reported: rc.reportReceivedDate, summary: clip(rc.summary) })),
      };
    })
    .sort((x, y) => y.complaints - x.complaints || x.name.localeCompare(y.name));
  return {
    key,
    vehicle: vehicleLabel(base.vehicle),
    totalComplaints: base.complaints.length,
    totalRecalls: base.recalls.length,
    comparedWith: others.map((o) => vehicleLabel(o.vehicle)),
    parts,
  };
}
