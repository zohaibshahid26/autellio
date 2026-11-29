// llm-core against a mocked transport: no network, no LiteLLM, no real key.
import { describe, expect, it } from "vitest";
import type { LlmRequest } from "@/lib/agents/port";
import { LlmError } from "@/lib/agents/port";
import { TOOL_SPECS } from "@/lib/agents/tools";
import { LiteLlmClient, RpmLimiter, type TelemetryLine } from "@/lib/llm-core";

const FAKE_KEY = "test-key-not-real-0000"; // synthetic; asserted never to appear in errors or logs

type Reply = { status: number; body: unknown; headers?: Record<string, string> };

function mockFetch(replies: Reply[]) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
  }) as typeof fetch;
  return { fn, calls };
}

const okBody = {
  id: "x",
  object: "chat.completion",
  created: 0,
  model: "claude-haiku",
  choices: [
    {
      index: 0,
      finish_reason: "tool_calls",
      message: {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "call_1", type: "function", function: { name: "submit_plan", arguments: '{"focusComponent":"FUEL","hypotheses":[],"samplingStrategy":"recent"}' } }],
      },
    },
  ],
  usage: { prompt_tokens: 321, completion_tokens: 45, total_tokens: 366 },
};

const req = (over: Partial<LlmRequest> = {}): LlmRequest => ({
  role: "investigator",
  step: "plan",
  model: "claude-haiku",
  temperature: 0,
  maxTokens: 300,
  messages: [{ role: "system", content: "s" }, { role: "user", content: "u" }],
  tools: [TOOL_SPECS.submit_plan],
  toolChoice: { name: "submit_plan" },
  ...over,
});

function client(fetchFn: typeof fetch, over: Partial<ConstructorParameters<typeof LiteLlmClient>[0]> = {}) {
  const logs: TelemetryLine[] = [];
  const c = new LiteLlmClient({
    baseURL: "https://gateway.example.test/v1",
    apiKey: FAKE_KEY,
    isLiveEnabled: () => true,
    fetch: fetchFn,
    limiter: new RpmLimiter(100, 0),
    log: (l) => logs.push(l),
    ...over,
  });
  return { c, logs };
}

describe("llm-core: request mapping", () => {
  it("sends the explicit model, max_tokens, tools, and a named tool_choice; parses tool calls, usage, and cost", async () => {
    const m = mockFetch([{ status: 200, body: okBody, headers: { "x-litellm-response-cost": "0.00042" } }]);
    const { c, logs } = client(m.fn);
    const r = await c.complete(req({ model: "claude-haiku", maxTokens: 777 }));
    const sent = m.calls[0].body;
    expect(m.calls[0].url).toBe("https://gateway.example.test/v1/chat/completions");
    expect(sent.model).toBe("claude-haiku");
    expect(sent.max_tokens).toBe(777);
    expect(sent.tool_choice).toEqual({ type: "function", function: { name: "submit_plan" } });
    expect((sent.tools as { function: { name: string } }[])[0].function.name).toBe("submit_plan");
    expect(r.toolCalls[0]).toMatchObject({ id: "call_1", name: "submit_plan" });
    expect(r.usage).toEqual({ inputTokens: 321, outputTokens: 45 });
    expect(r.costUsd).toBeCloseTo(0.00042);
    expect(logs[0]).toMatchObject({ ok: true, model: "claude-haiku", tokensIn: 321, tokensOut: 45 });
  });

  it("maps assistant tool calls and tool results back into OpenAI message format", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    const { c } = client(m.fn);
    await c.complete(
      req({
        messages: [
          { role: "user", content: "u" },
          { role: "assistant", content: null, toolCalls: [{ id: "t1", name: "nhtsa_inspect_vehicle", arguments: '{"optionId":"P1"}' }] },
          { role: "tool", toolCallId: "t1", content: "{}" },
        ],
        toolChoice: "auto",
      }),
    );
    const msgs = m.calls[0].body.messages as Record<string, unknown>[];
    expect(msgs[1]).toMatchObject({ role: "assistant", tool_calls: [{ id: "t1", type: "function" }] });
    expect(msgs[2]).toEqual({ role: "tool", tool_call_id: "t1", content: "{}" });
    expect(m.calls[0].body.tool_choice).toBe("auto");
  });

  it("sends Sonnet's forced submits as auto + an instruction (the gateway rejects forced tool_choice for it)", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    const { c } = client(m.fn);
    await c.complete(req({ model: "claude-sonnet-5-5", toolChoice: { name: "submit_plan" } }));
    const sent = m.calls[0].body;
    expect(sent.tool_choice).toBe("auto");
    const msgs = sent.messages as { role: string; content: string }[];
    expect(msgs.at(-1)).toEqual({ role: "user", content: "Call the submit_plan tool now. Reply only with that tool call." });
    expect((sent.tools as unknown[]).length).toBe(1);
  });

  it("sends thinking between_tools and no temperature on Sonnet calls (the verified probe setting)", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    await client(m.fn).c.complete(req({ model: "claude-sonnet-5-5", temperature: 0.2 }));
    expect(m.calls[0].body.thinking).toEqual({ type: "between_tools" });
    expect(m.calls[0].body).not.toHaveProperty("temperature");
  });

  it("sends no thinking parameter and keeps temperature on Haiku calls", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    await client(m.fn).c.complete(req({ model: "claude-haiku", temperature: 0 }));
    expect(m.calls[0].body).not.toHaveProperty("thinking");
    expect(m.calls[0].body.temperature).toBe(0);
  });

  it("keeps a true forced tool_choice for Haiku", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    await client(m.fn).c.complete(req({ model: "claude-haiku" }));
    expect(m.calls[0].body.tool_choice).toEqual({ type: "function", function: { name: "submit_plan" } });
  });

  it("reports null cost when the gateway sends no cost header", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    expect((await client(m.fn).c.complete(req())).costUsd).toBeNull();
  });
});

describe("llm-core: guardrails before sending", () => {
  it.each(["", "gpt-4o", "claude-opus-5-5", "Claude-sonnet-5-5"])("rejects model %j without a network call", async (model) => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    await expect(client(m.fn).c.complete(req({ model }))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(m.calls).toHaveLength(0);
  });

  it.each([0, -5, 4_001, 1.5])("rejects maxTokens %j", async (maxTokens) => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    await expect(client(m.fn).c.complete(req({ maxTokens }))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(m.calls).toHaveLength(0);
  });

  it("blocks every call when the kill switch is off", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    await expect(client(m.fn, { isLiveEnabled: () => false }).c.complete(req())).rejects.toMatchObject({ code: "LIVE_DISABLED" });
    expect(m.calls).toHaveLength(0);
  });

  it("enforces the requests-per-minute limit", async () => {
    const m = mockFetch([{ status: 200, body: okBody }]);
    const { c } = client(m.fn, { limiter: new RpmLimiter(2, 0) });
    await c.complete(req());
    await c.complete(req());
    await expect(c.complete(req())).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(m.calls).toHaveLength(2);
  });

  it("refuses to construct without a base URL or key", () => {
    expect(() => new LiteLlmClient({ baseURL: "", apiKey: "k", isLiveEnabled: () => true })).toThrow(LlmError);
    expect(() => new LiteLlmClient({ baseURL: "https://x.test/v1", apiKey: "", isLiveEnabled: () => true })).toThrow(LlmError);
  });
});

describe("llm-core: errors and retries", () => {
  it("retries transport errors at most twice (3 attempts), then fails with UPSTREAM", async () => {
    const m = mockFetch([{ status: 500, body: { error: { message: "boom" } } }]);
    await expect(client(m.fn).c.complete(req())).rejects.toMatchObject({ code: "UPSTREAM" });
    expect(m.calls).toHaveLength(3);
  }, 20_000);

  it("disables the instance after a budget error and fails fast afterwards", async () => {
    const m = mockFetch([{ status: 400, body: { error: { message: "Budget has been exceeded! Current cost: 25.01, Max budget: 25.0" } } }]);
    const { c } = client(m.fn);
    await expect(c.complete(req())).rejects.toMatchObject({ code: "BUDGET_EXHAUSTED" });
    expect(c.disabled).toBe(true);
    await expect(c.complete(req())).rejects.toMatchObject({ code: "BUDGET_EXHAUSTED" });
    expect(m.calls).toHaveLength(1);
  });

  it("never puts the key or the upstream body in errors or telemetry", async () => {
    const m = mockFetch([{ status: 403, body: { error: { message: `key ${FAKE_KEY} rejected, request body echoed` } } }]);
    const { c, logs } = client(m.fn);
    const err = (await c.complete(req()).then(
      () => new LlmError("UPSTREAM", "expected a failure"),
      (e: unknown) => e as LlmError,
    ));
    expect(String(err.message)).not.toContain(FAKE_KEY);
    expect(String(err.message)).not.toContain("echoed");
    expect(JSON.stringify(logs)).not.toContain(FAKE_KEY);
    expect(logs[0]).toMatchObject({ ok: false, error: "BUDGET_EXHAUSTED" });
  });
});
