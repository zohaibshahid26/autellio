/**
 * Replay file schema (DATA_AND_SAFETY §6). A replay is valid only if it was
 * recorded with the current prompt version and its event sequence is well formed.
 * Pure: no I/O.
 */
import { z } from "zod";
import { PROMPT_VERSION } from "../config";
import type { AutellioEvent, CaseFile } from "../events/types";

const EVENT_TYPES = [
  "run.started",
  "step",
  "plan",
  "tool.call",
  "tool.result",
  "agent.note",
  "pivot.decision",
  "gate.result",
  "skeptic.objection",
  "revision",
  "verdict",
  "budget.update",
  "run.completed",
  "run.error",
] as const;

const EventShape = z.object({
  seq: z.number().int().positive(),
  t: z.number().min(0),
  actor: z.enum(["code", "investigator", "reader", "skeptic"]),
  type: z.enum(EVENT_TYPES),
  payload: z.record(z.string(), z.unknown()),
});

const CaseFileShape = z
  .object({
    schemaVersion: z.literal(1),
    caseId: z.string(),
    vehicle: z.object({ make: z.string(), model: z.string(), modelYear: z.number().int() }),
    focusComponent: z.string(),
    verdict: z.object({ level: z.enum(["WARRANTS_ENGINEERING_REVIEW", "WATCH", "INSUFFICIENT_EVIDENCE"]) }).passthrough(),
    ledger: z.array(z.unknown()),
    checks: z.array(z.unknown()),
    disclaimers: z.array(z.string()).min(1),
  })
  .passthrough();

export const ReplayFileSchema = z.object({
  schemaVersion: z.literal(1),
  presetId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  recordedAt: z.string(),
  promptVersion: z.string(),
  models: z.record(z.string(), z.string()),
  caps: z.record(z.string(), z.number()),
  dataSnapshotDate: z.string(),
  recordedCostUsd: z.number().min(0),
  events: z.array(EventShape).min(2),
  caseFile: CaseFileShape,
});

export interface ReplayFile {
  schemaVersion: 1;
  presetId: string;
  recordedAt: string;
  promptVersion: string;
  models: Record<string, string>;
  caps: Record<string, number>;
  dataSnapshotDate: string;
  recordedCostUsd: number;
  events: AutellioEvent[];
  caseFile: CaseFile;
}

export type ReplayValidation = { ok: true; replay: ReplayFile } | { ok: false; reason: string };

export function validateReplay(json: unknown, expectedPresetId?: string): ReplayValidation {
  const r = ReplayFileSchema.safeParse(json);
  if (!r.success) {
    const issue = r.error.issues[0];
    return { ok: false, reason: `${issue.path.join(".") || "(root)"}: ${issue.message}` };
  }
  const replay = r.data as unknown as ReplayFile;
  if (expectedPresetId && replay.presetId !== expectedPresetId) return { ok: false, reason: "presetId does not match the file" };
  if (replay.promptVersion !== PROMPT_VERSION) {
    return { ok: false, reason: `recorded with prompts ${replay.promptVersion}; current is ${PROMPT_VERSION} (re-record)` };
  }
  const ev = replay.events;
  if (ev[0].type !== "run.started") return { ok: false, reason: "first event must be run.started" };
  const terminal = ev.filter((e) => e.type === "run.completed" || e.type === "run.error");
  if (terminal.length !== 1 || ev[ev.length - 1] !== terminal[0]) return { ok: false, reason: "exactly one terminal event, and it must be last" };
  if (ev[ev.length - 1].type !== "run.completed") return { ok: false, reason: "a replay must end with run.completed" };
  for (let i = 0; i < ev.length; i++) {
    if (ev[i].seq !== i + 1) return { ok: false, reason: `event ${i} has seq ${ev[i].seq}, expected ${i + 1}` };
    if (i > 0 && ev[i].t < ev[i - 1].t) return { ok: false, reason: `event ${i} goes back in time` };
  }
  return { ok: true, replay };
}
