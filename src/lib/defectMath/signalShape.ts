/**
 * Check C: signal shape (SPEC §7.2 C). Buckets complaints by filing month.
 *   Spike:     busiest SPIKE_WINDOW_DAYS window holds ≥ SPIKE_SHARE of complaints
 *              AND fewer than SPIKE_MAX_ACTIVE_MONTHS months are active.
 *   Sustained: ≥ SUSTAINED_MIN_ACTIVE_MONTHS active months across ≥ SUSTAINED_MIN_QUARTERS quarters.
 *   Mixed:     anything else.
 * Recall-aligned: a spike starting 0–RECALL_ALIGNED_DAYS days after any recall report date.
 * Only "Sustained" flags, and only with ≥ SUSTAINED_MIN_COMPLAINTS complaints (Phase 1
 * tuning: with fewer, almost any vehicle looked "sustained").
 */
import { THRESHOLDS, type ThresholdValues } from "../config";
export type { ThresholdValues };
import type { ComponentGroup } from "../ingest/components";
import { dayNumberToIso, isoToDayNumber, monthKey, quarterKey } from "../ingest/dates";
import { complaintsInGroup } from "./incidents";
import type { CheckOutcome, VehicleData } from "./types";

export type Shape = "SPIKE" | "SUSTAINED" | "MIXED" | "NO_DATA";

export interface MonthBucket {
  month: string;
  count: number;
}

export function monthlyBuckets(dates: string[]): MonthBucket[] {
  const counts = new Map<string, number>();
  for (const d of dates) counts.set(monthKey(d), (counts.get(monthKey(d)) ?? 0) + 1);
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count }));
}

/** Busiest window of `windowDays` consecutive days (inclusive). */
export function busiestWindow(dates: string[], windowDays: number): { start: string | null; count: number } {
  const days = dates.map(isoToDayNumber).sort((a, b) => a - b);
  let best = 0;
  let bestStart: number | null = null;
  let j = 0;
  for (let i = 0; i < days.length; i++) {
    if (j < i) j = i;
    while (j + 1 < days.length && days[j + 1] - days[i] <= windowDays - 1) j++;
    const count = j - i + 1;
    if (count > best) {
      best = count;
      bestStart = days[i];
    }
  }
  return { start: bestStart === null ? null : dayNumberToIso(bestStart), count: best };
}

export function checkSignalShape(
  data: VehicleData,
  group: ComponentGroup,
  th: ThresholdValues = THRESHOLDS,
): CheckOutcome {
  const complaints = complaintsInGroup(data.complaints, group).filter((c) => c.filedDate !== null);
  const dates = complaints.map((c) => c.filedDate as string);
  const thresholds = {
    SPIKE_WINDOW_DAYS: th.SPIKE_WINDOW_DAYS,
    SPIKE_SHARE: th.SPIKE_SHARE,
    SPIKE_MAX_ACTIVE_MONTHS: th.SPIKE_MAX_ACTIVE_MONTHS,
    SUSTAINED_MIN_ACTIVE_MONTHS: th.SUSTAINED_MIN_ACTIVE_MONTHS,
    SUSTAINED_MIN_QUARTERS: th.SUSTAINED_MIN_QUARTERS,
    SUSTAINED_MIN_COMPLAINTS: th.SUSTAINED_MIN_COMPLAINTS,
    RECALL_ALIGNED_DAYS: th.RECALL_ALIGNED_DAYS,
  };

  const buckets = monthlyBuckets(dates);
  const total = dates.length;
  if (total === 0) {
    return {
      check: "C",
      vehicle: data.vehicle,
      group,
      flagged: false,
      label: "No data",
      numbers: { complaintsWithDate: 0 },
      thresholds,
      evidence: { odis: [], campaigns: [] },
      detail: { shape: "NO_DATA" as Shape, buckets },
    };
  }

  const activeMonths = buckets.length;
  const quarters = new Set(dates.map(quarterKey)).size;
  const window = busiestWindow(dates, th.SPIKE_WINDOW_DAYS);
  const isSpike = window.count / total >= th.SPIKE_SHARE && activeMonths < th.SPIKE_MAX_ACTIVE_MONTHS;
  const isSustained = activeMonths >= th.SUSTAINED_MIN_ACTIVE_MONTHS && quarters >= th.SUSTAINED_MIN_QUARTERS;
  const shape: Shape = isSpike ? "SPIKE" : isSustained ? "SUSTAINED" : "MIXED";

  let alignedCampaign: string | null = null;
  if (shape === "SPIKE" && window.start) {
    const start = isoToDayNumber(window.start);
    for (const r of data.recalls) {
      if (!r.reportReceivedDate) continue;
      const gap = start - isoToDayNumber(r.reportReceivedDate);
      if (gap >= 0 && gap <= th.RECALL_ALIGNED_DAYS) {
        alignedCampaign = r.campaign;
        break;
      }
    }
  }

  const label =
    shape === "SUSTAINED"
      ? total >= th.SUSTAINED_MIN_COMPLAINTS
        ? "Sustained"
        : "Sustained, below the minimum count"
      : shape === "SPIKE" ? (alignedCampaign ? "Spike (recall-aligned)" : "Spike") : "Mixed";

  const windowOdis = window.start
    ? complaints
        .filter((c) => {
          const d = isoToDayNumber(c.filedDate as string) - isoToDayNumber(window.start as string);
          return d >= 0 && d <= th.SPIKE_WINDOW_DAYS - 1;
        })
        .map((c) => c.odi)
    : [];

  return {
    check: "C",
    vehicle: data.vehicle,
    group,
    flagged: shape === "SUSTAINED" && total >= th.SUSTAINED_MIN_COMPLAINTS,
    label,
    numbers: {
      complaintsWithDate: total,
      activeMonths,
      activeQuarters: quarters,
      busiestWindowComplaints: window.count,
    },
    thresholds,
    evidence: { odis: windowOdis, campaigns: alignedCampaign ? [alignedCampaign] : [] },
    detail: {
      shape,
      buckets,
      busiestWindowStart: window.start,
      alignedCampaign,
      firstFiled: dates.reduce((a, b) => (a < b ? a : b)),
      lastFiled: dates.reduce((a, b) => (a > b ? a : b)),
    },
  };
}
