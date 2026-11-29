// PLAN.md checks 3.2 and 3.3 (pulled into Phase 2 with the loop): caps are
// enforced in code, and shedding follows priority — Reader batches first, then
// recheck, then revise, then pivot. BRIEF and REVIEW are never shed.
import { describe, expect, it } from "vitest";
import { runInvestigation } from "@/lib/orchestrator/run";
import { BASE, makeDeps, ofType } from "./helpers/scenario";
import { ScriptedLlm, submit, tools } from "./helpers/scriptedLlm";

const input = { vehicle: BASE, focusComponent: "FUEL" as const };

async function runWithCalls(maxCalls: number) {
  const llm = new ScriptedLlm();
  const { deps, events } = makeDeps(llm, { caps: { MAX_LLM_CALLS: maxCalls } });
  const cf = await runInvestigation(input, deps);
  const count = (k: string) => llm.kinds().filter((x) => x === k).length;
  return { llm, cf, events, count };
}

describe("call cap and priority shedding", () => {
  it.each([12, 8, 6, 5, 3, 2])("never exceeds MAX_LLM_CALLS = %i", async (cap) => {
    const { llm, cf } = await runWithCalls(cap);
    expect(llm.requests.length).toBeLessThanOrEqual(cap);
    expect(cf).not.toBeNull();
    expect(cf!.caps.LLM_CALLS.used).toBeLessThanOrEqual(cap);
  });

  it("cap 8: sheds the round-2 Reader batch, revise, and recheck; keeps pivot, brief, review", async () => {
    const { count } = await runWithCalls(8);
    expect([count("plan"), count("reader"), count("pivot"), count("brief"), count("review"), count("revise"), count("recheck")]).toEqual([1, 2, 2, 1, 2, 0, 0]);
  });

  it("cap 6: sheds every Reader batch before touching pivot, brief, or review", async () => {
    const { count, cf } = await runWithCalls(6);
    expect([count("reader"), count("pivot"), count("brief"), count("review"), count("revise"), count("recheck")]).toEqual([0, 2, 1, 2, 0, 0]);
    expect(cf!.checks.find((c) => c.id === "B:FORD_ESCAPE_2022")!.detail.b2Status).toBe("reader_not_run");
  });

  it("cap 5: keeps pivot; review runs as a single forced turn", async () => {
    const { count } = await runWithCalls(5);
    expect([count("reader"), count("pivot"), count("brief"), count("review"), count("revise")]).toEqual([0, 2, 1, 1, 0]);
  });

  it("cap 3: sheds pivot too, but still runs plan, brief, and review", async () => {
    const { count, events } = await runWithCalls(3);
    expect([count("plan"), count("pivot"), count("brief"), count("review")]).toEqual([1, 0, 1, 1]);
    expect(ofType(events, "step").filter((e) => e.payload.state === "S7").at(-1)?.payload.status).toBe("skipped");
  });

  it("cap 2: review can't run, so the verdict is INSUFFICIENT_EVIDENCE with CAP_REACHED", async () => {
    const { cf } = await runWithCalls(2);
    expect(cf!.verdict.level).toBe("INSUFFICIENT_EVIDENCE");
    expect(cf!.verdict.reasons).toContain("CAP_REACHED");
  });
});

describe("token cap (check 3.3)", () => {
  it("skips steps whose preflight estimate would exceed MAX_RUN_TOKENS and records RUN_TOKENS", async () => {
    const llm = new ScriptedLlm();
    const { deps, events } = makeDeps(llm, { caps: { MAX_RUN_TOKENS: 9_000 } });
    const cf = await runInvestigation(input, deps);
    expect(cf).not.toBeNull();
    expect(cf!.caps.RUN_TOKENS.used).toBeLessThanOrEqual(9_000);
    const hits = ofType(events, "budget.update").flatMap((e) => e.payload.capsHit);
    expect(hits).toContain("RUN_TOKENS");
    expect(llm.requests.length).toBeLessThan(11);
  });
});

describe("branch and narrative caps", () => {
  it("rejects a 4th inspection with BRANCH_CAP and never examines more than 4 vehicles", async () => {
    const llm = new ScriptedLlm({
      pivot: (req) => {
        return req.step.endsWith("turn1")
          ? tools(["P1", "P2", "P3", "P1", "P2"].map((optionId) => ({ name: "nhtsa_inspect_vehicle", args: { optionId } })))
          : submit("submit_pivots", { chosen: [{ optionId: "P1", rationale: "a" }, { optionId: "P2", rationale: "b" }, { optionId: "P3", rationale: "c" }], stop: true });
      },
    });
    const { deps } = makeDeps(llm, { caps: { MAX_BRANCHES: 2 } });
    const cf = await runInvestigation(input, deps);
    expect(cf!.caps.BRANCHES.used).toBeLessThanOrEqual(2);
    expect(cf!.vehiclesExamined.length).toBeLessThanOrEqual(3);
  });

  it("never codes more than MAX_NARRATIVES_CODED narratives", async () => {
    const llm = new ScriptedLlm();
    const { deps } = makeDeps(llm, { caps: { MAX_NARRATIVES_CODED: 15 } });
    const cf = await runInvestigation(input, deps);
    expect(cf!.caps.NARRATIVES.used).toBeLessThanOrEqual(15);
  });
});
