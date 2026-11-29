// The 80,000-token cap must hold even when the real tokenizer counts more input
// tokens than the character estimate (first final recording hit 81,708).
import { describe, expect, it } from "vitest";
import type { LlmPort, LlmRequest, LlmResponse } from "@/lib/agents/port";
import { Budget, CALIBRATION_MARGIN, estimateTokens } from "@/lib/orchestrator/budget";
import { runInvestigation } from "@/lib/orchestrator/run";
import { BASE, makeDeps } from "./helpers/scenario";
import { ScriptedLlm } from "./helpers/scriptedLlm";

describe("budget calibration", () => {
  it("raises the prompt estimate to the worst observed ratio plus margin, and never lowers it", () => {
    const b = new Budget();
    const chars = 30_000;
    expect(b.estimatePrompt(chars)).toBe(estimateTokens(chars));
    b.calibrate(chars, estimateTokens(chars) * 2); // real tokenizer counted 2× the estimate
    expect(b.calibrationFactor).toBeCloseTo(2 * CALIBRATION_MARGIN, 5);
    b.calibrate(chars, Math.round(estimateTokens(chars) * 0.5)); // a cheaper call doesn't lower it
    expect(b.calibrationFactor).toBeCloseTo(2 * CALIBRATION_MARGIN, 5);
    expect(b.estimatePrompt(chars)).toBe(Math.ceil(estimateTokens(chars) * 2 * CALIBRATION_MARGIN));
  });

  it("blocks a call whose calibrated estimate plus max_tokens would cross the cap", () => {
    const b = new Budget({ MAX_RUN_TOKENS: 10_000 });
    b.recordUsage("claude-haiku", { inputTokens: 6_000, outputTokens: 0 });
    b.calibrate(9_000, 6_000); // estimate was 3,000; real 6,000 → factor 2.3
    expect(b.preflight(3_000, 1_000)).toEqual({ ok: true }); // 6,000 + 2,300 + 1,000 = 9,300
    expect(b.preflight(4_000, 1_000)).toEqual({ ok: false, cap: "RUN_TOKENS" }); // 6,000 + 3,067 + 1,000 > 10,000
  });
});

/** Wraps the scripted model: input tokens = 2× the character estimate, output = full max_tokens. */
class WorstCaseTokens implements LlmPort {
  constructor(private readonly inner: ScriptedLlm) {}
  async complete(req: LlmRequest): Promise<LlmResponse> {
    const r = await this.inner.complete(req);
    const chars = JSON.stringify(req.messages).length + JSON.stringify(req.tools).length;
    return { ...r, usage: { inputTokens: Math.ceil((chars / 3) * 2), outputTokens: req.maxTokens } };
  }
}

describe("skipped steps name the limit that stopped them", () => {
  it("says 'token limit' when the token cap (not the call cap) blocks a step", async () => {
    const { deps, events } = makeDeps(new WorstCaseTokens(new ScriptedLlm()), { caps: { MAX_RUN_TOKENS: 20_000 } });
    await runInvestigation({ vehicle: BASE, focusComponent: "FUEL" }, deps);
    const reasons = events.flatMap((e) => (e.type === "step" && (e.payload.status === "skipped" || e.payload.status === "failed") && e.payload.reason ? [e.payload.reason] : []));
    expect(reasons).toContain("Skipped: token limit reached");
    expect(reasons).toContain("Token limit reached before the brief");
    expect(reasons.some((r) => /call limit/i.test(r))).toBe(false);
  });
});

describe("token priority shedding at the real cap", () => {
  it("at 80,000 tokens, BRIEF and REVIEW still run under a 2× tokenizer with full outputs; recheck is shed first", async () => {
    const inner = new ScriptedLlm();
    const { deps, events } = makeDeps(new WorstCaseTokens(inner), { caps: { MAX_RUN_TOKENS: 80_000 } });
    const cf = await runInvestigation({ vehicle: BASE, focusComponent: "FUEL" }, deps);
    const kinds = inner.kinds();
    expect(kinds).toContain("brief");
    expect(kinds.filter((k) => k === "review").length).toBeGreaterThanOrEqual(1);
    expect(cf!.skeptic.reviewed).toBe(true);
    expect(cf!.caps.RUN_TOKENS.used).toBeLessThanOrEqual(80_000);
    // Optional steps go first: the recheck is shed for tokens, or (if the revision was shed for tokens
    // too) has nothing to recheck. Either way it never runs at the protected steps' expense.
    const last = (st: string) => events.filter((e) => e.type === "step" && e.payload.state === st).at(-1);
    const s12 = last("S12");
    const s13 = last("S13");
    const r13 = s13 && s13.type === "step" ? s13.payload.reason : "";
    expect(["Skipped: token limit reached", "No revision to recheck"]).toContain(r13);
    if (r13 === "No revision to recheck") expect(s12 && s12.type === "step" ? s12.payload.reason : "").toBe("Skipped: token limit reached");
  });

  it("concurrent Reader batches can't oversubscribe the token budget (held until they return)", () => {
    const b = new Budget({ MAX_RUN_TOKENS: 10_000 });
    expect(b.preflight(3_000, 3_000)).toEqual({ ok: true }); // 1,000 + 3,000
    const h1 = b.hold(3_000, 3_000);
    expect(b.preflight(3_000, 3_000)).toEqual({ ok: true }); // 4,000 held + 4,000 = 8,000
    const h2 = b.hold(3_000, 3_000);
    expect(b.preflight(3_000, 3_000)).toEqual({ ok: false, cap: "RUN_TOKENS" }); // 8,000 + 4,000 > 10,000
    b.release(h1);
    b.release(h2);
    expect(b.preflight(3_000, 3_000)).toEqual({ ok: true });
  });
});

describe("run token cap under a pessimistic tokenizer", () => {
  it.each([80_000, 40_000, 20_000])("never exceeds MAX_RUN_TOKENS = %i", async (cap) => {
    const inner = new ScriptedLlm();
    const { deps } = makeDeps(new WorstCaseTokens(inner), { caps: { MAX_RUN_TOKENS: cap } });
    const cf = await runInvestigation({ vehicle: BASE, focusComponent: "FUEL" }, deps);
    expect(cf).not.toBeNull();
    expect(cf!.caps.RUN_TOKENS.used).toBeLessThanOrEqual(cap);
  });
});
