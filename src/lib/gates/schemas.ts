/**
 * Gate G6: zod schemas for every forced `submit_*` tool and every tool argument
 * (AGENTS §3). The same schemas generate the JSON Schema sent to the model, so
 * the contract and the validator can't drift apart.
 */
import { z } from "zod";
import { COMPONENT_GROUPS } from "../ingest/components";

const check = z.enum(["A", "B", "C"]);
const ledgerId = z.string().regex(/^E-\d{3}$/);
const odi = z.string().regex(/^\d{6,9}$/);

export const SubmitPlan = z
  .object({
    focusComponent: z.enum(COMPONENT_GROUPS),
    hypotheses: z.array(z.object({ check, text: z.string().min(1).max(240) }).strict()).max(3),
    samplingStrategy: z.enum(["post_remedy", "recall_mentions", "severity", "recent"]),
  })
  .strict();

export const SubmitPivots = z
  .object({
    chosen: z
      .array(z.object({ optionId: z.string().regex(/^P[1-8]$/), rationale: z.string().min(1).max(400) }).strict())
      .max(3),
    stop: z.boolean(),
  })
  .strict();

export const ClaimItem = z
  .object({
    text: z.string().min(1).max(280),
    ledgerRefs: z.array(ledgerId).min(1).max(10),
    /** Models sometimes echo the claim id back; it's accepted and ignored (code assigns ids). */
    id: z.string().max(20).optional(),
    check: check.optional(),
  })
  .strict();

export const SubmitBrief = z
  .object({
    claims: z.array(ClaimItem).min(1).max(8),
    addressedObjections: z.array(z.string()).optional(),
  })
  .strict();

export const FAILURE_MODES = [
  "stall_or_power_loss",
  "leak",
  "fire_or_smoke",
  "noise_or_vibration",
  "warning_light",
  "no_start",
  "braking_loss",
  "steering_loss",
  "electrical_fault",
  "other",
  "unclear",
] as const;

export const TagItem = z
  .object({
    odi,
    failureMode: z.enum(FAILURE_MODES),
    repairMentioned: z.boolean(),
    recurrenceAfterRepair: z.boolean(),
    quote: z.string().min(12).max(200),
  })
  .strict();

export const SubmitTags = z.object({ tags: z.array(TagItem).max(20) }).strict();

export const OBJECTION_KINDS = [
  "missing_denominator",
  "reporting_spike",
  "small_sample",
  "symptom_vs_cause",
  "unsupported_claim",
  "scope_ambiguity",
  "remedy_date_proxy",
  "other",
] as const;

export const ObjectionItem = z
  .object({
    severity: z.enum(["low", "medium", "high"]),
    kind: z.enum(OBJECTION_KINDS),
    text: z.string().min(1).max(400),
    targets: z.array(z.string().min(1)).min(1),
  })
  .strict();

export const SubmitReview = z.object({ objections: z.array(ObjectionItem).max(6) }).strict();

// ---------------------------------------------------------------------------
// Lenient envelopes for item-level salvage. The strict schemas above define the
// tool contract sent to the model; these validate the envelope only, and each
// item is then checked on its own (`salvage`). One bad item is dropped and
// logged, instead of discarding the whole submission (final recordings: one
// over-long objection voided an entire Skeptic review).
// ---------------------------------------------------------------------------
export const SubmitBriefEnvelope = z
  .object({ claims: z.array(z.unknown()).min(1).max(8), addressedObjections: z.array(z.string()).optional() })
  .strict();
export const SubmitTagsEnvelope = z.object({ tags: z.array(z.unknown()).max(20) }).strict();
export const SubmitReviewEnvelope = z.object({ objections: z.array(z.unknown()).max(6) }).strict();

export interface Salvaged<T> {
  kept: { index: number; item: T }[];
  rejected: { index: number; reason: string; raw: unknown }[];
}

/** Validate each item of an array on its own; keep the valid ones, report the rest. */
export function salvage<T>(item: z.ZodType<T>, items: readonly unknown[]): Salvaged<T> {
  const out: Salvaged<T> = { kept: [], rejected: [] };
  items.forEach((raw, index) => {
    const r = item.safeParse(raw);
    if (r.success) out.kept.push({ index, item: r.data });
    else {
      const issue = r.error.issues[0];
      out.rejected.push({ index, raw, reason: `${issue.path.join(".") || "(item)"}: ${issue.message}` });
    }
  });
  return out;
}

export const SubmitRecheck = z
  .object({
    results: z.array(
      z.object({ objectionId: z.string(), resolved: z.boolean(), reason: z.string().max(400) }).strict(),
    ),
  })
  .strict();

export const InspectVehicleArgs = z.object({ optionId: z.string().regex(/^P[1-8]$/) }).strict();
export const ReadComplaintsArgs = z.object({ odiNumbers: z.array(odi).min(1).max(5) }).strict();
export const RecheckArgs = z.object({ checkId: z.string().regex(/^[ABC]:[A-Z0-9_]+$/) }).strict();
export const GetLedgerArgs = z.object({ ids: z.array(ledgerId).min(1).max(10) }).strict();

export type SubmitPlanT = z.infer<typeof SubmitPlan>;
export type SubmitPivotsT = z.infer<typeof SubmitPivots>;
export type SubmitBriefT = z.infer<typeof SubmitBrief>;
export type SubmitTagsT = z.infer<typeof SubmitTags>;
export type SubmitReviewT = z.infer<typeof SubmitReview>;
export type ClaimItemT = z.infer<typeof ClaimItem>;
export type ObjectionItemT = z.infer<typeof ObjectionItem>;
export type TagItemT = z.infer<typeof TagItem>;
export type SubmitRecheckT = z.infer<typeof SubmitRecheck>;

export type SchemaResult<T> = { ok: true; data: T } | { ok: false; reason: string };

/** G6: parse a tool-call argument string (or object) against a schema. */
export function validateArgs<T>(schema: z.ZodType<T>, raw: unknown): SchemaResult<T> {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ok: false, reason: "arguments are not valid JSON" };
    }
  }
  const r = schema.safeParse(value);
  if (r.success) return { ok: true, data: r.data };
  const issue = r.error.issues[0];
  return { ok: false, reason: `${issue.path.join(".") || "(root)"}: ${issue.message}` };
}

/** JSON Schema for the model's function definitions (OpenAI-compatible `parameters`). */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema) as Record<string, unknown>;
  delete js.$schema;
  return js;
}
