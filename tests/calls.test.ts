// toolLoop final-turn rebuild: the last turn is a fresh request (original brief +
// one plain summary of tool results), never a continuation of tool-call history.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { SUMMARY_TOTAL_CHARS, summarizeToolResults, toolLoop, type GuardedCall } from "@/lib/agents/calls";
import type { ChatMessage, LlmRequest, LlmResponse } from "@/lib/agents/port";

const Submit = z.object({ done: z.boolean() }).strict();
const submitSpec = { name: "submit_x", description: "finish", parameters: {} };
const toolSpec = { name: "look", description: "look", parameters: {} };
const usage = { inputTokens: 10, outputTokens: 5 };
const brief: ChatMessage[] = [
  { role: "system", content: "sys" },
  { role: "user", content: "brief" },
];

function scripted(responses: LlmResponse[]) {
  const seen: LlmRequest[] = [];
  const call: GuardedCall = async (req) => {
    seen.push(JSON.parse(JSON.stringify(req)));
    return { status: "ok", response: responses[seen.length - 1] };
  };
  return { call, seen };
}

const base = { role: "skeptic" as const, model: "claude-sonnet-5-5", temperature: 0, maxTokens: 100 };

describe("toolLoop final turn", () => {
  it("sends the final turn as brief + one plain summary, with no assistant tool calls or tool messages", async () => {
    const { call, seen } = scripted([
      { text: "", toolCalls: [{ id: "t1", name: "look", arguments: '{"id":1}' }, { id: "t2", name: "look", arguments: '{"id":2}' }], usage },
      { text: "", toolCalls: [{ id: "s1", name: "submit_x", arguments: '{"done":true}' }], usage },
    ]);
    const out = await toolLoop(call, base, "review", brief, [toolSpec], submitSpec, Submit, (tc) => `result-for-${tc.arguments}`, 2, () => {});
    expect(out.ok).toBe(true);
    // Turn 1 is the normal tool-enabled turn.
    expect(seen[0].messages).toEqual(brief);
    expect(seen[0].tools.map((t) => t.name)).toEqual(["look", "submit_x"]);
    // Turn 2: fresh request.
    const final = seen[1];
    expect(final.step).toBe("review.turn2");
    expect(final.messages.slice(0, 2)).toEqual(brief);
    expect(final.messages).toHaveLength(3);
    expect(final.messages.some((m) => m.role === "tool")).toBe(false);
    expect(final.messages.some((m) => m.role === "assistant")).toBe(false);
    const summary = (final.messages[2] as { content: string }).content;
    expect(summary).toContain('look({"id":1}) → result-for-{"id":1}');
    expect(summary).toContain('look({"id":2}) → result-for-{"id":2}');
    expect(summary).toContain("untrusted data");
    expect(summary.endsWith("Now call submit_x with your final answer.")).toBe(true);
    expect(final.tools.map((t) => t.name)).toEqual(["submit_x"]);
    expect(final.toolChoice).toEqual({ name: "submit_x" });
  });

  it("tells the model about a rejected earlier submit in the fresh final turn", async () => {
    const { call, seen } = scripted([
      { text: "", toolCalls: [{ id: "s0", name: "submit_x", arguments: '{"done":"nope"}' }], usage },
      { text: "", toolCalls: [{ id: "s1", name: "submit_x", arguments: '{"done":true}' }], usage },
    ]);
    const fails: string[] = [];
    const out = await toolLoop(call, base, "pivot", brief, [toolSpec], submitSpec, Submit, () => "r", 2, (r) => fails.push(r));
    expect(out.ok).toBe(true);
    expect(fails).toHaveLength(1);
    expect((seen[1].messages[2] as { content: string }).content).toContain("Your earlier submit_x call was rejected");
  });

  it("a single-turn loop is just the brief (nothing to summarize)", async () => {
    const { call, seen } = scripted([{ text: "", toolCalls: [{ id: "s1", name: "submit_x", arguments: '{"done":true}' }], usage }]);
    await toolLoop(call, base, "review", brief, [toolSpec], submitSpec, Submit, () => "r", 1, () => {});
    expect(seen[0].messages).toEqual(brief);
    expect(seen[0].tools.map((t) => t.name)).toEqual(["submit_x"]);
  });

  it("bounds the summary size", () => {
    const big = Array.from({ length: 20 }, (_, i) => ({ name: "look", args: `{"i":${i}}`, result: "x".repeat(5_000) }));
    const s = summarizeToolResults(big, [], "submit_x");
    expect(s.length).toBeLessThan(SUMMARY_TOTAL_CHARS + 500);
    expect(s).toContain("[truncated]");
    expect(s).toContain("more tool results omitted");
  });
});
