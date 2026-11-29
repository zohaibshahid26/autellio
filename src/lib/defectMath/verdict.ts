/**
 * Verdict rules (SPEC §7.4, AGENTS §2 step 13). Code decides; nothing can raise
 * the verdict above the ceiling computed from deterministic checks.
 */
import { THRESHOLDS, type Verdict } from "../config";

export const VERDICT_RANK: Record<Verdict, number> = {
  INSUFFICIENT_EVIDENCE: 0,
  WATCH: 1,
  WARRANTS_ENGINEERING_REVIEW: 2,
};

function minVerdict(a: Verdict, b: Verdict): Verdict {
  return VERDICT_RANK[a] <= VERDICT_RANK[b] ? a : b;
}

export interface VerdictObjection {
  id: string;
  severity: "low" | "medium" | "high";
  resolved: boolean;
}

export interface VerdictInput {
  checks: { check: "A" | "B" | "C"; flagged: boolean }[];
  groupComplaints: number;
  objections?: VerdictObjection[];
  /** All brief claims failed the evidence gates. */
  briefEmpty?: boolean;
  /** Data unavailable, or a cap stopped the run before any check completed. */
  noCompletedChecks?: boolean;
  minGroupComplaints?: number;
}

export interface VerdictResult {
  level: Verdict;
  ceiling: Verdict;
  reasons: string[];
  downgradedBy: string[];
}

export function ceilingVerdict(input: VerdictInput): { ceiling: Verdict; reasons: string[] } {
  const min = input.minGroupComplaints ?? THRESHOLDS.MIN_GROUP_COMPLAINTS;
  if (input.noCompletedChecks || input.checks.length === 0) {
    return { ceiling: "INSUFFICIENT_EVIDENCE", reasons: ["No check completed"] };
  }
  const flagged = input.checks.filter((c) => c.flagged).map((c) => c.check);
  if (flagged.length === 0) {
    return { ceiling: "INSUFFICIENT_EVIDENCE", reasons: ["No check flagged"] };
  }
  if (input.groupComplaints < min) {
    return {
      ceiling: "WATCH",
      reasons: [`Flagged: ${flagged.join(", ")}`, `Group complaints below minimum of ${min}`],
    };
  }
  // Phase 1 tuning: signal shape is context, not a finding. Review needs A or B.
  if (!flagged.includes("A") && !flagged.includes("B")) {
    return {
      ceiling: "WATCH",
      reasons: [`Flagged: ${flagged.join(", ")}`, "Signal shape alone is not enough for review"],
    };
  }
  return { ceiling: "WARRANTS_ENGINEERING_REVIEW", reasons: [`Flagged: ${flagged.join(", ")}`] };
}

export function computeVerdict(input: VerdictInput): VerdictResult {
  const { ceiling, reasons } = ceilingVerdict(input);
  let level = ceiling;
  const downgradedBy: string[] = [];
  const unresolved = (input.objections ?? []).filter((o) => !o.resolved);

  // Any high objection caps at WATCH, resolved or not: a high objection says the
  // flag itself may be invalid, and qualifying the brief's wording doesn't make
  // the flag valid again (first final recording, 2026-11-28).
  const highs = (input.objections ?? []).filter((o) => o.severity === "high");
  if (highs.length > 0 && VERDICT_RANK[level] > VERDICT_RANK.WATCH) {
    level = minVerdict(level, "WATCH");
    downgradedBy.push(...highs.map((o) => o.id));
    reasons.push("High-severity Skeptic objection raised");
  }
  const mediums = unresolved.filter((o) => o.severity === "medium");
  if (mediums.length > 2 && VERDICT_RANK[level] > VERDICT_RANK.WATCH) {
    level = minVerdict(level, "WATCH");
    downgradedBy.push(...mediums.map((o) => o.id));
    reasons.push("More than 2 unresolved medium Skeptic objections");
  }
  if (input.briefEmpty && VERDICT_RANK[level] > VERDICT_RANK.WATCH) {
    level = "WATCH";
    reasons.push("No claims passed evidence gates");
  }
  return { level, ceiling, reasons, downgradedBy };
}
