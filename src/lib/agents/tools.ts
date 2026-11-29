/**
 * Tool definitions (AGENTS §3). Parameter schemas are generated from the zod
 * schemas in gates/schemas.ts so the model contract and gate G6 can't drift.
 * Executors live in the orchestrator, which owns run state; all are read-only.
 */
import { TOOL_RESULT_TOKEN_CAP } from "../config";
import {
  GetLedgerArgs,
  InspectVehicleArgs,
  ReadComplaintsArgs,
  RecheckArgs,
  SubmitBrief,
  SubmitPivots,
  SubmitPlan,
  SubmitRecheck,
  SubmitReview,
  SubmitTags,
  jsonSchemaOf,
} from "../gates/schemas";
import type { ToolSpec } from "./port";

export const TOOL_SPECS = {
  nhtsa_inspect_vehicle: {
    name: "nhtsa_inspect_vehicle",
    description:
      "Inspect one pivot option from the menu. Returns code-computed counts for the focus component group in that vehicle-year: complaints, incidents, recall coverage, and checks A/B/C with flags. Use only option ids from the menu. Each call uses one of 3 branch slots.",
    parameters: jsonSchemaOf(InspectVehicleArgs),
  },
  nhtsa_read_complaints: {
    name: "nhtsa_read_complaints",
    description:
      "Read redacted excerpts (max 600 chars each) for up to 5 ODI numbers that appear in the ledger. Use to test whether cited complaints support a claim.",
    parameters: jsonSchemaOf(ReadComplaintsArgs),
  },
  case_recheck: {
    name: "case_recheck",
    description:
      "Recompute one check deterministically and return its inputs, thresholds, and result. Use to verify a number or flag before objecting to it.",
    parameters: jsonSchemaOf(RecheckArgs),
  },
  case_get_ledger: {
    name: "case_get_ledger",
    description: "Return full ledger entries (label, value, sources, producedBy) for up to 10 ids.",
    parameters: jsonSchemaOf(GetLedgerArgs),
  },
  submit_plan: {
    name: "submit_plan",
    description: "Submit the investigation plan: focus component group, up to 3 hypotheses tied to checks A/B/C, and a sampling strategy.",
    parameters: jsonSchemaOf(SubmitPlan),
  },
  submit_pivots: {
    name: "submit_pivots",
    description: "Submit up to 3 chosen pivot option ids with a rationale each, and whether to stop.",
    parameters: jsonSchemaOf(SubmitPivots),
  },
  submit_brief: {
    name: "submit_brief",
    description: "Submit 1–8 short claims, each citing 1–10 ledger ids (E-###). Include negative results.",
    parameters: jsonSchemaOf(SubmitBrief),
  },
  submit_tags: {
    name: "submit_tags",
    description: "Submit one tag per complaint, with an exact quote copied from that complaint.",
    parameters: jsonSchemaOf(SubmitTags),
  },
  submit_review: {
    name: "submit_review",
    description: "Submit up to 6 objections with severity, kind, text, and targets (claim ids or check ids).",
    parameters: jsonSchemaOf(SubmitReview),
  },
  submit_recheck: {
    name: "submit_recheck",
    description: "For each earlier objection, say whether the revised brief resolved it.",
    parameters: jsonSchemaOf(SubmitRecheck),
  },
} satisfies Record<string, ToolSpec>;

export type ToolSpecName = keyof typeof TOOL_SPECS;

const MAX_RESULT_CHARS = TOOL_RESULT_TOKEN_CAP * 4;

/** Serialize a tool result, truncating with guidance if it exceeds the token cap. */
export function toolResultText(result: unknown): { text: string; truncated: boolean } {
  const text = JSON.stringify(result);
  if (text.length <= MAX_RESULT_CHARS) return { text, truncated: false };
  return {
    text: text.slice(0, MAX_RESULT_CHARS) + '…"[truncated: request fewer ids to see full results]"',
    truncated: true,
  };
}

export function toolError(code: string, message: string): { error: { code: string; message: string } } {
  return { error: { code, message } };
}
