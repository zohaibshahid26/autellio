/**
 * Shared event and case-file types (ARCHITECTURE.md §4–5). Imported by server
 * and client; contains no runtime secrets.
 */
import type { CapId as BudgetCapId } from "../orchestrator/caps";
import type { Verdict } from "../config";
import type { ComponentGroup } from "../ingest/components";
import type { VehicleRef } from "../nhtsa/types";

export type { Verdict, ComponentGroup, VehicleRef };
export type CapId = BudgetCapId;

export type Actor = "code" | "investigator" | "reader" | "skeptic";
export type CheckId = "A" | "B" | "C";
export type GateId = "G1_REFS" | "G2_NUMBERS" | "G3_QUOTE" | "G4_WORDING" | "G5_PII" | "G6_SCHEMA";
export type ToolName = "nhtsa_inspect_vehicle" | "nhtsa_read_complaints" | "case_recheck" | "case_get_ledger";
export type SamplingStrategy = "post_remedy" | "recall_mentions" | "severity" | "recent";
export type ErrorCode =
  | "BAD_INPUT"
  | "PASSCODE_REQUIRED"
  | "LIVE_DISABLED"
  | "RATE_LIMITED"
  | "DATA_UNAVAILABLE"
  | "UPSTREAM_LLM"
  | "CAP_REACHED"
  | "ABORTED"
  | "INTERNAL";

/** Orchestrator states S1–S15 shown in the routing sheet (DESIGN §6.3). */
export type StateId =
  | "S1" | "S2" | "S3" | "S4" | "S5" | "S6" | "S7" | "S8"
  | "S9" | "S10" | "S11" | "S12" | "S13" | "S14" | "S15";
export type StepStatus = "running" | "done" | "skipped" | "failed";

export interface CapLimits {
  MAX_ROUNDS: number;
  MAX_BRANCHES: number;
  MAX_REVISIONS: number;
  MAX_LLM_CALLS: number;
  MAX_RUN_TOKENS: number;
  MAX_NARRATIVES_CODED: number;
}

interface EventBase<T extends string, P> {
  seq: number;
  t: number;
  actor: Actor;
  type: T;
  payload: P;
}

export type AutellioEvent =
  | EventBase<
      "run.started",
      {
        runId: string;
        mode: "live" | "replay";
        vehicle: VehicleRef;
        focusComponent: ComponentGroup | null;
        caps: CapLimits;
        dataSnapshotDate: string;
      }
    >
  | EventBase<"step", { state: StateId; status: StepStatus; reason?: string }>
  | EventBase<
      "plan",
      {
        focusComponent: ComponentGroup;
        hypotheses: { id: string; check: CheckId; text: string }[];
        samplingStrategy: SamplingStrategy;
        fallback: boolean;
      }
    >
  | EventBase<"tool.call", { callId: string; tool: ToolName; args: Record<string, unknown> }>
  | EventBase<
      "tool.result",
      { callId: string; tool: ToolName; ok: boolean; summary: string; ledgerRefs: string[]; truncated: boolean }
    >
  | EventBase<"agent.note", { text: string }>
  | EventBase<
      "pivot.decision",
      {
        menu: { optionId: string; type: string; vehicle: VehicleRef; why: string }[];
        chosen: { optionId: string; rationale: string }[];
        declined: string[];
        stop: boolean;
      }
    >
  | EventBase<"gate.result", { gate: GateId; subject: string; pass: boolean; reason?: string }>
  | EventBase<
      "skeptic.objection",
      { objectionId: string; severity: "low" | "medium" | "high"; kind: string; text: string; targets: string[] }
    >
  | EventBase<"revision", { revision: 1; addressed: string[]; claimsBefore: number; claimsAfter: number }>
  | EventBase<"verdict", { verdict: Verdict; reasons: string[]; downgradedBy: string[] }>
  | EventBase<
      "budget.update",
      { calls: number; tokensIn: number; tokensOut: number; costEstimateUsd: number | null; capsHit: CapId[] }
    >
  | EventBase<"run.completed", { caseFile: CaseFile }>
  | EventBase<"run.error", { code: ErrorCode; message: string; recoverable: boolean; replayUrl?: string }>;

export type EventType = AutellioEvent["type"];
export type EventPayload<T extends EventType> = Extract<AutellioEvent, { type: T }>["payload"];

export interface LedgerSource {
  type: "odi" | "campaign";
  id: string;
}

export interface LedgerEntry {
  id: string; // "E-001"
  kind: "count" | "date" | "recall" | "complaint" | "quote" | "threshold";
  label: string;
  value: number | string;
  sources: LedgerSource[];
  producedBy: string;
  /** Which check produced it, if any (used by gate G1). */
  check?: CheckId;
  /** The vehicle the entry is about (used by gate G2's model-year allowance). */
  vehicle?: VehicleRef;
  /** Overview entries are per component group; agent briefs only include the focus group. */
  group?: ComponentGroup;
}

export interface CheckResult {
  id: string; // "A:FORD_ESCAPE_2022"
  check: CheckId;
  vehicle: VehicleRef;
  group: ComponentGroup;
  flagged: boolean;
  label: string;
  numbers: Record<string, number>;
  thresholds: Record<string, number>;
  ledgerRefs: string[];
  detail: Record<string, unknown>;
}

export interface Claim {
  id: string;
  text: string;
  ledgerRefs: string[];
  check?: CheckId;
}

export interface Objection {
  id: string;
  severity: "low" | "medium" | "high";
  kind: string;
  text: string;
  targets: string[];
  resolved: boolean;
}

export interface CaseFile {
  schemaVersion: 1;
  caseId: string;
  vehicle: VehicleRef;
  focusComponent: ComponentGroup;
  mode: "live" | "replay";
  dataSnapshotDate: string;
  vehiclesExamined: VehicleRef[];
  checks: CheckResult[];
  ledger: LedgerEntry[];
  brief: { claims: Claim[]; droppedClaims: { text: string; gate: GateId; reason: string }[]; revised: boolean };
  skeptic: { objections: Objection[]; reviewed: boolean };
  verdict: { level: Verdict; ceiling: Verdict; reasons: string[]; downgradedBy: string[] };
  buyerSummary: string;
  caps: Record<CapId, { used: number; limit: number }>;
  costEstimateUsd: number | null;
  disclaimers: string[];
}
