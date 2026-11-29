/**
 * Per-run budget: call, token, round, branch, revision, and narrative counters,
 * plus the preflight check run before every LLM call (ARCHITECTURE §3).
 * Caps are enforced here in code, never in prompts.
 */
import { CAPS, PRICE_TABLE_USD_PER_MTOK } from "../config";
import type { CapLimits } from "../events/types";
import type { CapId } from "./caps";

export type Preflight = { ok: true } | { ok: false; cap: CapId };

/**
 * Base prompt-token estimate (3 characters per token). The Budget then
 * self-calibrates: the first final recording showed that a fixed chars/3.5 rule
 * under-estimated JSON-heavy prompts, letting one call push the run past the
 * 80,000-token cap (81,708).
 */
export function estimateTokens(chars: number): number {
  return Math.ceil(chars / 3);
}

/**
 * Tokens kept free for BRIEF + REVIEW while optional pre-brief steps (Reader
 * batches, pivot turns) run, scaled down for small caps. Measured live use of
 * brief + two review turns was about 35k tokens (final recordings, 2026-11-28).
 */
export const MANDATORY_TOKEN_RESERVE = 35_000;
export const MANDATORY_TOKEN_RESERVE_SHARE = 0.45;
export function mandatoryReserve(maxRunTokens: number): number {
  return Math.min(MANDATORY_TOKEN_RESERVE, Math.floor(maxRunTokens * MANDATORY_TOKEN_RESERVE_SHARE));
}

/** Safety margin applied on top of the worst observed actual/estimate ratio. */
export const CALIBRATION_MARGIN = 1.15;

export class Budget {
  readonly caps: CapLimits;
  calls = 0;
  tokensIn = 0;
  tokensOut = 0;
  rounds = 0;
  branches = 0;
  revisions = 0;
  narratives = 0;
  readonly capsHit = new Set<CapId>();
  private costUsd: number | null = 0;
  /** Multiplier on the base estimate; only ever grows, from real usage. */
  private calibration = 1;
  /** Tokens held by approved calls that haven't returned yet (concurrent Reader batches). */
  private pendingTokens = 0;

  constructor(caps: Partial<CapLimits> = {}, private readonly prices = PRICE_TABLE_USD_PER_MTOK) {
    this.caps = { ...CAPS, ...caps };
  }

  get tokens(): number {
    return this.tokensIn + this.tokensOut;
  }

  /** Calibrated prompt-token estimate used by preflight. */
  estimatePrompt(promptChars: number): number {
    return Math.ceil(estimateTokens(promptChars) * this.calibration);
  }

  get calibrationFactor(): number {
    return this.calibration;
  }

  /**
   * Check call and token caps before an LLM call; records which cap blocked it.
   * Output is reserved at its full `maxTokens` (the gateway enforces it), and the
   * prompt at its calibrated estimate, so used + this call stays ≤ MAX_RUN_TOKENS.
   */
  preflight(promptChars: number, maxTokens: number, reserveTokens = 0): Preflight {
    if (this.calls >= this.caps.MAX_LLM_CALLS) return this.hit("LLM_CALLS");
    if (this.tokens + this.pendingTokens + this.estimatePrompt(promptChars) + maxTokens + reserveTokens > this.caps.MAX_RUN_TOKENS) return this.hit("RUN_TOKENS");
    return { ok: true };
  }

  /** Hold an approved call's worst-case usage until it returns, so parallel calls can't oversubscribe. */
  hold(promptChars: number, maxTokens: number): number {
    const held = this.estimatePrompt(promptChars) + maxTokens;
    this.pendingTokens += held;
    return held;
  }

  release(held: number): void {
    this.pendingTokens = Math.max(0, this.pendingTokens - held);
  }

  /** Learn from a real call: the estimate never again falls below observed reality (+ margin). */
  calibrate(promptChars: number, actualInputTokens: number): void {
    const base = estimateTokens(promptChars);
    if (base <= 0 || actualInputTokens <= 0) return;
    this.calibration = Math.max(this.calibration, (actualInputTokens / base) * CALIBRATION_MARGIN);
  }

  /** Count a call as soon as it is sent (failed calls still count). */
  startCall(): void {
    this.calls++;
  }

  /**
   * Record tokens and cost. When the gateway reports the actual cost of the call
   * (LiteLLM `x-litellm-response-cost`), that wins over the price table.
   */
  recordUsage(model: string, usage: { inputTokens: number; outputTokens: number }, reportedCostUsd?: number | null): void {
    this.tokensIn += usage.inputTokens;
    this.tokensOut += usage.outputTokens;
    if (typeof reportedCostUsd === "number" && Number.isFinite(reportedCostUsd) && this.costUsd !== null) {
      this.costUsd += reportedCostUsd;
      return;
    }
    const price = (this.prices as Record<string, { input: number | null; output: number | null }>)[model];
    if (!price || price.input === null || price.output === null || this.costUsd === null) {
      this.costUsd = null; // unknown until prices are measured (no guessing)
      return;
    }
    this.costUsd += (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
  }

  cost(): number | null {
    return this.costUsd === null ? null : Math.round(this.costUsd * 10_000) / 10_000;
  }

  hit(cap: CapId): { ok: false; cap: CapId } {
    this.capsHit.add(cap);
    return { ok: false, cap };
  }

  remainingNarratives(): number {
    return Math.max(0, this.caps.MAX_NARRATIVES_CODED - this.narratives);
  }

  remainingBranches(): number {
    return Math.max(0, this.caps.MAX_BRANCHES - this.branches);
  }

  usage(): Record<CapId, { used: number; limit: number }> {
    return {
      ROUNDS: { used: this.rounds, limit: this.caps.MAX_ROUNDS },
      BRANCHES: { used: this.branches, limit: this.caps.MAX_BRANCHES },
      REVISIONS: { used: this.revisions, limit: this.caps.MAX_REVISIONS },
      LLM_CALLS: { used: this.calls, limit: this.caps.MAX_LLM_CALLS },
      RUN_TOKENS: { used: this.tokens, limit: this.caps.MAX_RUN_TOKENS },
      NARRATIVES: { used: this.narratives, limit: this.caps.MAX_NARRATIVES_CODED },
    };
  }
}
