/**
 * Autellio.ai — single source of truth for caps, thresholds, flags, models,
 * prices, and required UI copy. Values mirror SPEC.md §7, AGENTS.md §1, and
 * DATA_AND_SAFETY.md §4. Change a value here only together with its owning doc.
 *
 * This module holds no secrets. LiteLLM credentials are read only in src/lib/llm.ts.
 */

// ---------------------------------------------------------------------------
// Hard caps (SPEC §7.6, CLAUDE.md). Enforced in code by orchestrator/budget.ts.
// ---------------------------------------------------------------------------
export const CAPS = {
  MAX_ROUNDS: 2,
  MAX_BRANCHES: 3,
  MAX_REVISIONS: 1,
  MAX_LLM_CALLS: 12,
  MAX_RUN_TOKENS: 80_000,
  MAX_NARRATIVES_CODED: 40,
} as const;

/** Narratives per Complaint Reader batch (SPEC §7.6). */
export const READER_BATCH_SIZE = 20;
/** Reader batches per run: 2 in round 1, 1 in round 2 (ARCHITECTURE §3). */
export const MAX_READER_BATCHES = 3;
/**
 * Narrative budget split (MAX_NARRATIVES_CODED = 40 total): round 1 codes up to
 * 30 base-vehicle narratives (batches of 20 + 10); round 2 gets the remainder.
 */
export const ROUND1_NARRATIVES = 30;
/** Investigator PIVOT and Skeptic REVIEW turn limits (AGENTS §2). */
export const MAX_PIVOT_TURNS = 2;
export const MAX_REVIEW_TURNS = 2;
/** Pivot menu size (AGENTS §2). */
export const MAX_MENU_OPTIONS = 8;
/** Transport retries per LLM call, and per-call timeout (DATA_AND_SAFETY §9). */
export const LLM_MAX_RETRIES = 2;
export const LLM_TIMEOUT_MS = 30_000;
/** Max parallel LLM calls inside one run (Reader batches only). */
export const LLM_MAX_PARALLEL = 3;
/** Tool result summaries are truncated to roughly this many tokens. */
export const TOOL_RESULT_TOKEN_CAP = 1_500;

// ---------------------------------------------------------------------------
// Check thresholds (SPEC §7.2, §7.4). Tuned in Phase 1 against snapshots
// (PLAN.md decisions log, 2026-11-28): the original B1 and C rules flagged
// nearly every vehicle, including the control.
// ---------------------------------------------------------------------------
export const THRESHOLDS = {
  SCOPE_MIN_COMPLAINTS: 10,
  /** A2: no examined vehicle has any recall for the group, yet the base has at least this many. */
  SCOPE_NO_RECALL_MIN: 50,
  REMEDY_LAG_DAYS: 60,
  /** B1: post-remedy complaints whose narrative mentions a recall repair (keyword rule). */
  POST_REMEDY_MIN: 10,
  RECURRENCE_QUOTES_MIN: 2,
  SPIKE_WINDOW_DAYS: 42,
  SPIKE_SHARE: 0.5,
  SPIKE_MAX_ACTIVE_MONTHS: 4,
  SUSTAINED_MIN_ACTIVE_MONTHS: 6,
  SUSTAINED_MIN_QUARTERS: 3,
  /** C flags "Sustained" only with at least this many group complaints. */
  SUSTAINED_MIN_COMPLAINTS: 15,
  RECALL_ALIGNED_DAYS: 45,
  MIN_GROUP_COMPLAINTS: 15,
} as const;

export type ThresholdValues = { [K in keyof typeof THRESHOLDS]: number };

// ---------------------------------------------------------------------------
// Models and per-agent call settings (AGENTS §1).
// ---------------------------------------------------------------------------
export const MODELS = {
  investigator: "claude-sonnet-5-5",
  reader: "claude-haiku",
  skeptic: "claude-sonnet-5-5",
} as const;

/**
 * Gateway capabilities per model, measured by `npm run probe` and the thinking
 * probe (2026-11-28; PLAN.md P3).
 *
 * claude-sonnet-5-5 on this gateway (Bedrock):
 *   - rejects a forced tool_choice ("tool"/"any" not supported), so forced
 *     submits are sent as "auto" with only the submit tool offered plus an
 *     explicit instruction; gate G6 still validates;
 *   - runs extended thinking by default, which spent the whole output limit on
 *     hidden reasoning. `thinking: {type: "between_tools"}` (the gateway's
 *     own suggestion; `disabled` is rejected) gives a direct answer: a
 *     6-objection submit_review used 779 output tokens and no thinking block.
 */
export const MODEL_CAPABILITIES: Record<string, { forcedToolChoice: boolean; extraBody?: Record<string, unknown>; omitTemperature?: boolean }> = {
  // omitTemperature: the verified probe call (D1) sent no temperature; match it exactly.
  "claude-sonnet-5-5": { forcedToolChoice: false, extraBody: { thinking: { type: "between_tools" } }, omitTemperature: true },
  "claude-haiku": { forcedToolChoice: true },
};

export const AGENT_SETTINGS = {
  investigator: { temperature: 0.2, maxTokens: 2_500 },
  reader: { temperature: 0, maxTokens: 3_000 },
  skeptic: { temperature: 0.2, maxTokens: 2_500 },
} as const;

/**
 * USD per 1M tokens. Placeholders until Phase 1 measures real gateway prices
 * (PLAN.md P1). `null` means "not yet measured": cost estimates report as unknown
 * rather than guessing.
 */
export const PRICE_TABLE_USD_PER_MTOK: Record<
  (typeof MODELS)[keyof typeof MODELS],
  { input: number | null; output: number | null }
> = {
  "claude-sonnet-5-5": { input: null, output: null },
  "claude-haiku": { input: null, output: null },
};

// ---------------------------------------------------------------------------
// Rate limits (ARCHITECTURE §8). Best-effort, per instance.
// ---------------------------------------------------------------------------
export const RATE_LIMITS = {
  LIVE_RUNS_PER_HOUR_PER_IP: 3,
  REPLAY_REQUESTS_PER_MIN_PER_IP: 60,
  LIVE_CONCURRENCY_PER_INSTANCE: 2,
} as const;

export const NHTSA_FETCH = {
  TIMEOUT_MS: 8_000,
  MAX_RETRIES: 2,
  BACKOFF_MS: [500, 1_500],
} as const;

export const REPLAY = {
  SPEEDS: [1, 2, 4] as const,
  MAX_GAP_MS: 2_500,
  HEARTBEAT_MS: 15_000,
} as const;

// ---------------------------------------------------------------------------
// Feature flags. Read on every call (never cached at module load) and fail
// closed: unset or anything other than "true" means disabled (ARCHITECTURE §8).
// ---------------------------------------------------------------------------
function flag(name: string): boolean {
  return process.env[name]?.trim().toLowerCase() === "true";
}

/** Kill switch for live runs. Replay never depends on it. */
export function isLiveEnabled(): boolean {
  return flag("AUTELLIO_LIVE_ENABLED");
}

/**
 * Optional shared passcode for live runs (budget lock, not an account system). Read per request.
 * Unset or blank means no passcode is required. Replays never need it.
 */
export function livePasscode(): string | null {
  const v = process.env.LIVE_PASSCODE?.trim();
  return v ? v : null;
}

/** Stretch: custom make/model/year in live mode (SPEC §10). */
export function isCustomVehiclesEnabled(): boolean {
  return flag("AUTELLIO_CUSTOM_VEHICLES");
}

// ---------------------------------------------------------------------------
// Required UI copy (DATA_AND_SAFETY §4). Exact strings; never reword in components.
// ---------------------------------------------------------------------------
export const COPY = {
  UNVERIFIED:
    "Complaints are unverified consumer reports submitted to NHTSA. They have not been confirmed as defects.",
  NOT_AFFILIATED:
    "Autellio is an independent demo. It is not affiliated with or endorsed by NHTSA, the U.S. Department of Transportation, or any vehicle manufacturer.",
  NO_RATES: "Counts are not rates: no sales or fleet denominator is available.",
  REMEDY_PROXY:
    "Remedy-available date is estimated as recall report date + 60 days; actual availability varies.",
  NOT_ADVICE:
    "For research and triage only. Not legal, safety, or purchasing advice. Check open recalls for a specific vehicle at nhtsa.gov/recalls.",
  REDACTED: "Excerpts are redacted to remove personal information and may be truncated.",
} as const;

export function attributionCopy(dataSnapshotDate: string): string {
  return `Source: NHTSA (National Highway Traffic Safety Administration), via api.nhtsa.gov. Data snapshot: ${dataSnapshotDate}.`;
}

export const VERDICT_COPY = {
  WARRANTS_ENGINEERING_REVIEW: {
    label: "Warrants engineering review",
    subLabel: "Public data shows a pattern worth a closer look by qualified engineers.",
  },
  WATCH: {
    label: "Watch",
    subLabel: "Some signals, but the evidence has open questions.",
  },
  INSUFFICIENT_EVIDENCE: {
    label: "Insufficient evidence",
    subLabel: "Public data isn't enough to support a conclusion.",
  },
} as const;

export type Verdict = keyof typeof VERDICT_COPY;

/** Disclaimers copied into every CaseFile (ARCHITECTURE §5). */
export function caseFileDisclaimers(dataSnapshotDate: string): string[] {
  return [
    attributionCopy(dataSnapshotDate),
    COPY.UNVERIFIED,
    COPY.NOT_AFFILIATED,
    COPY.NO_RATES,
    COPY.REMEDY_PROXY,
    COPY.NOT_ADVICE,
  ];
}

/** Prompt version stamped into replays; a mismatch invalidates a replay. */
export const PROMPT_VERSION = "v1";
