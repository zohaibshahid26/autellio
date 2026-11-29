import type { ComponentGroup } from "../ingest/components";
import type { CleanComplaint, CleanRecall } from "../ingest/types";
import type { VehicleRef } from "../nhtsa/types";

/** One vehicle-year's clean data, as loaded from a snapshot. */
export interface VehicleData {
  vehicle: VehicleRef;
  complaints: CleanComplaint[];
  recalls: CleanRecall[];
}

export type CheckId = "A" | "B" | "C";

/**
 * Result of one deterministic check. Every number here is computed by code;
 * Phase 2 wraps these into ledger entries (ARCHITECTURE §5 CheckResult).
 */
export interface CheckOutcome {
  check: CheckId;
  vehicle: VehicleRef;
  group: ComponentGroup;
  flagged: boolean;
  /** Short code-written label, e.g. "Sustained", "Uncovered year: 2021". */
  label: string;
  numbers: Record<string, number>;
  thresholds: Record<string, number>;
  /** ODI numbers and campaign numbers that support the numbers. */
  evidence: { odis: string[]; campaigns: string[] };
  /** Check-specific structured detail (per-vehicle rows, buckets, …). */
  detail: Record<string, unknown>;
}

export function vehicleLabel(v: VehicleRef): string {
  const model = v.model
    .split(/\s+/)
    .map((w) => (/\d|-/.test(w) || w.length <= 3 ? w : w.charAt(0) + w.slice(1).toLowerCase()))
    .join(" ");
  const make = v.make.charAt(0) + v.make.slice(1).toLowerCase();
  return `${v.modelYear} ${make} ${model}`;
}
