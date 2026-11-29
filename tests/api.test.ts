// API handlers (PLAN checks 4.1–4.6 at the unit level): investigate, replay, health,
// SSE framing, and rate limiting. Real Request/Response objects; no network, no LLM.
import { describe, expect, it, vi } from "vitest";
import { PASSCODE_HEADER, handleHealth, handleInvestigate, handleReplay, passcodeMatches, type InvestigateDeps } from "@/lib/api/handlers";
import { HEARTBEAT_FRAME, parseSse, sseFrame, sseStream } from "@/lib/events/sse";
import type { AutellioEvent } from "@/lib/events/types";
import { ConcurrencyGate, SlidingWindowLimiter, clientKey } from "@/lib/ratelimit";
import { loadReplay } from "@/lib/replay/store";
import { vehicleKey } from "@/lib/nhtsa/types";
import { BASE, SIBLINGS, scenario } from "./helpers/scenario";
import { ScriptedLlm, submit } from "./helpers/scriptedLlm";

const data = scenario();
const PRESET = { id: "test-escape", vehicle: BASE, focusComponent: "FUEL" as const };

function deps(over: Partial<InvestigateDeps> = {}, llm = new ScriptedLlm()): InvestigateDeps {
  return {
    isLiveEnabled: () => true,
    isCustomVehiclesEnabled: () => false,
    isBudgetExhausted: () => false,
    getLlm: () => llm,
    findPreset: (id) => (id === PRESET.id ? PRESET : null),
    loadVehicle: (v) => data.get(vehicleKey(v)) ?? null,
    hasVehicle: (v) => data.has(vehicleKey(v)),
    siblings: () => SIBLINGS,
    snapshotDate: () => "2026-11-28",
    limiter: new SlidingWindowLimiter(3, 3_600_000),
    concurrency: new ConcurrencyGate(2),
    now: () => new Date("2026-11-28T12:00:00Z"),
    ...over,
  };
}

const post = (body: unknown, ip = "203.0.113.7", extra: Record<string, string> = {}) =>
  new Request("http://localhost/api/investigate", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1`, ...extra },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function events(res: Response): Promise<AutellioEvent[]> {
  return parseSse(await res.text());
}

describe("SSE framing", () => {
  it("encodes id/event/data frames on single lines", () => {
    const e = { seq: 7, t: 10, actor: "code", type: "agent.note", payload: { text: "line one\nline two" } } as AutellioEvent;
    const frame = sseFrame(e);
    expect(frame.startsWith("id: 7\nevent: agent.note\ndata: {")).toBe(true);
    expect(frame.endsWith("\n\n")).toBe(true);
    expect(frame.split("\n")).toHaveLength(5); // id, event, data, blank, blank
    expect(parseSse(frame)).toEqual([e]);
  });

  it("sends heartbeats and closes when the producer finishes", async () => {
    const stream = sseStream(async (send) => {
      await new Promise((r) => setTimeout(r, 30));
      send({ seq: 1, t: 0, actor: "code", type: "agent.note", payload: { text: "hi" } } as AutellioEvent);
    }, { heartbeatMs: 5 });
    const text = await new Response(stream).text();
    expect(text).toContain(HEARTBEAT_FRAME);
    expect(parseSse(text)).toHaveLength(1);
  });
});

describe("POST /api/investigate", () => {
  it("400 BAD_INPUT for malformed JSON, unknown fields, bad years, and script-like names (check 4.4)", async () => {
    for (const body of ["{not json", { presetId: "test-escape", mode: "live", extra: 1 }, { make: "<script>", model: "X", modelYear: 1800, mode: "live" }, { presetId: "nope", mode: "live" }]) {
      const res = await handleInvestigate(post(body), deps());
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe("BAD_INPUT");
    }
  });

  it("400 for a custom vehicle while custom vehicles are switched off", async () => {
    const res = await handleInvestigate(post({ make: "FORD", model: "ESCAPE", modelYear: 2022, mode: "live" }), deps());
    expect(res.status).toBe(400);
  });

  it("points mode=replay requests to the replay route", async () => {
    const res = await handleInvestigate(post({ presetId: "test-escape", mode: "replay" }), deps());
    expect(res.status).toBe(400);
    expect((await res.json()).replayUrl).toBe("/case/test-escape?mode=replay");
  });

  it("503 LIVE_DISABLED with a replayUrl when the kill switch is off, without touching the LLM (check 4.3)", async () => {
    let created = false;
    const res = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), deps({ isLiveEnabled: () => false, getLlm: () => ((created = true), new ScriptedLlm()) }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "LIVE_DISABLED", replayUrl: "/case/test-escape?mode=replay" });
    expect(created).toBe(false);
  });

  describe("live passcode (budget lock, not a login)", () => {
    const LIVE = { presetId: "test-escape", mode: "live" };
    const code = "synthetic-passcode-for-tests"; // synthetic

    it("401 PASSCODE_REQUIRED with a replayUrl when the passcode is missing or wrong, without touching the LLM or the rate limit", async () => {
      for (const header of [{}, { [PASSCODE_HEADER]: "wrong" }] as Record<string, string>[]) {
        let created = false;
        const limiter = new SlidingWindowLimiter(3, 3_600_000);
        const res = await handleInvestigate(post(LIVE, "203.0.113.7", header), deps({ livePasscode: () => code, limiter, getLlm: () => ((created = true), new ScriptedLlm()) }));
        expect(res.status).toBe(401);
        expect(await res.json()).toMatchObject({ code: "PASSCODE_REQUIRED", replayUrl: "/case/test-escape?mode=replay" });
        expect(created).toBe(false);
        expect(limiter.check("203.0.113.7").ok).toBe(true); // the failed attempt didn't use a live-run slot
      }
    });

    it("accepts the right passcode (surrounding spaces ignored) and streams the run", async () => {
      const res = await handleInvestigate(post(LIVE, "203.0.113.7", { [PASSCODE_HEADER]: `  ${code} ` }), deps({ livePasscode: () => code }));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/event-stream");
      await res.body?.cancel();
    });

    it("requires nothing when no passcode is configured", async () => {
      const res = await handleInvestigate(post(LIVE), deps({ livePasscode: () => null }));
      expect(res.status).toBe(200);
      await res.body?.cancel();
    });

    it("the kill switch still wins over a correct passcode", async () => {
      const res = await handleInvestigate(post(LIVE, "203.0.113.7", { [PASSCODE_HEADER]: code }), deps({ livePasscode: () => code, isLiveEnabled: () => false }));
      expect(res.status).toBe(503);
    });

    it("passcodeMatches compares exactly", () => {
      expect(passcodeMatches(code, code)).toBe(true);
      expect(passcodeMatches(code.toUpperCase(), code)).toBe(false);
      expect(passcodeMatches(code.slice(0, -1), code)).toBe(false);
      expect(passcodeMatches(null, code)).toBe(false);
      expect(passcodeMatches("", code)).toBe(false);
    });
  });

  it("503 when the budget is exhausted", async () => {
    const res = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), deps({ isBudgetExhausted: () => true }));
    expect(res.status).toBe(503);
  });

  it("503 (not an empty stream) when the gateway isn't configured", async () => {
    const res = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), deps({ getLlm: () => { throw new Error("CONFIG"); } }));
    expect(res.status).toBe(503);
  });

  it("429 RATE_LIMITED with retryAfterSec on the 4th live run from one IP in an hour (check 4.5)", async () => {
    const d = deps();
    for (let i = 0; i < 3; i++) await (await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), d)).text();
    const res = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), d);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.code).toBe("RATE_LIMITED");
    expect(body.retryAfterSec).toBeGreaterThan(0);
    // A different client is unaffected.
    const other = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }, "198.51.100.2"), d);
    expect(other.status).toBe(200);
    await other.text();
  });

  it("429 when the instance's live concurrency is full, and releases the slot when a run ends", async () => {
    const gate = new ConcurrencyGate(1);
    const held = gate.tryAcquire()!;
    expect((await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), deps({ concurrency: gate }))).status).toBe(429);
    held();
    const ok = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), deps({ concurrency: gate }));
    await ok.text();
    expect(gate.inUse).toBe(0);
  });

  it("streams a full capped investigation as SSE (scripted LLM)", async () => {
    const llm = new ScriptedLlm();
    const res = await handleInvestigate(post({ presetId: "test-escape", mode: "live" }), deps({}, llm));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const ev = await events(res);
    expect(ev[0].type).toBe("run.started");
    expect(ev.at(-1)?.type).toBe("run.completed");
    ev.forEach((e, i) => expect(e.seq).toBe(i + 1));
    expect(llm.requests.length).toBeLessThanOrEqual(12);
    const done = ev.at(-1)!;
    expect(done.type === "run.completed" && done.payload.caseFile.caseId).toBe("test-escape-20261128120000");
  });

  it("stops LLM calls when the client disconnects mid-run", async () => {
    const ac = new AbortController();
    const llm = new ScriptedLlm({
      plan: () => {
        ac.abort(); // client closes the tab during planning
        return submit("submit_plan", { focusComponent: "FUEL", hypotheses: [], samplingStrategy: "recent" });
      },
    });
    const req = new Request("http://localhost/api/investigate", { method: "POST", body: JSON.stringify({ presetId: "test-escape", mode: "live" }), signal: ac.signal, headers: { "x-forwarded-for": "192.0.2.9" } });
    const res = await handleInvestigate(req, deps({}, llm));
    await res.text().catch(() => "");
    expect(llm.requests.length).toBe(1);
  });
});

describe("GET /api/replay/{presetId}", () => {
  const instant = { loadReplay, limiter: new SlidingWindowLimiter(60, 60_000), sleep: async () => {} };
  const get = (id: string, speed = "4") => new Request(`http://localhost/api/replay/${id}?speed=${speed}`, { headers: { "x-forwarded-for": "203.0.113.50" } });

  it("streams every recorded event in order, ending with run.completed, relabeled as replay (check 4.1)", async () => {
    const recorded = loadReplay("ford-escape-2022-fuel");
    if (!recorded.ok) throw new Error(recorded.reason);
    const res = handleReplay(get("ford-escape-2022-fuel"), "ford-escape-2022-fuel", instant);
    expect(res.status).toBe(200);
    const ev = await events(res);
    expect(ev.map((e) => e.seq)).toEqual(recorded.replay.events.map((e) => e.seq));
    expect(ev[0].type === "run.started" && ev[0].payload.mode).toBe("replay");
    expect(ev.at(-1)?.type).toBe("run.completed");
  });

  it("404 for a preset without a replay, 400 for a malformed id", async () => {
    expect(handleReplay(get("no-such-preset"), "no-such-preset", instant).status).toBe(404);
    expect(handleReplay(get("bad"), "../../etc", instant).status).toBe(400);
  });

  it("rate-limits replay requests per IP (60/min)", async () => {
    const d = { ...instant, limiter: new SlidingWindowLimiter(2, 60_000) };
    await handleReplay(get("mazda-cx30-2022-control"), "mazda-cx30-2022-control", d).text();
    await handleReplay(get("mazda-cx30-2022-control"), "mazda-cx30-2022-control", d).text();
    expect(handleReplay(get("mazda-cx30-2022-control"), "mazda-cx30-2022-control", d).status).toBe(429);
  });

  it("works with no LiteLLM configuration and the kill switch off (check 4.2): it never touches config or the LLM", async () => {
    vi.stubEnv("LITELLM_BASE_URL", undefined);
    vi.stubEnv("LITELLM_API_KEY", undefined);
    vi.stubEnv("AUTELLIO_LIVE_ENABLED", "false");
    try {
      const ev = await events(handleReplay(get("honda-crv-2018-engine"), "honda-crv-2018-engine", instant));
      expect(ev.at(-1)?.type).toBe("run.completed");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("GET /api/health (check 4.6)", () => {
  it("returns live status, presets with replay availability, data date, and version; no secrets", async () => {
    const fakeKey = "test-key-not-real-0000"; // synthetic
    vi.stubEnv("LITELLM_API_KEY", fakeKey);
    const res = handleHealth({
      isLiveEnabled: () => false,
      isBudgetExhausted: () => false,
      presets: () => [{ ...PRESET, control: false }],
      hasValidReplay: () => true,
      snapshotDate: () => "2026-11-28",
      version: () => "abc1234",
    });
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      liveEnabled: false,
      livePasscodeRequired: false,
      presets: [{ id: "test-escape", vehicle: BASE, focusComponent: "FUEL", control: false, hasReplay: true }],
      dataSnapshotDate: "2026-11-28",
      version: "abc1234",
    });
    expect(text).not.toContain(fakeKey);
    vi.unstubAllEnvs();
    expect(text).not.toMatch(/litellm|sk-|api_key|apiKey/i);
  });

  it("says whether live runs need a passcode, never the passcode itself", async () => {
    vi.stubEnv("LIVE_PASSCODE", "synthetic-health-passcode"); // synthetic
    const res = handleHealth({ isLiveEnabled: () => true, isBudgetExhausted: () => false, livePasscodeRequired: () => true, presets: () => [], hasValidReplay: () => false, snapshotDate: () => "x", version: () => "dev" });
    const text = await res.text();
    vi.unstubAllEnvs();
    expect(JSON.parse(text).livePasscodeRequired).toBe(true);
    expect(text).not.toContain("synthetic-health-passcode");
  });

  it("reports live as off when the budget is exhausted even if the flag is on", async () => {
    const res = handleHealth({ isLiveEnabled: () => true, isBudgetExhausted: () => true, presets: () => [], hasValidReplay: () => false, snapshotDate: () => "x", version: () => "dev" });
    expect((await res.json()).liveEnabled).toBe(false);
  });
});

describe("rate limit primitives", () => {
  it("sliding window allows `limit` hits per window per key and reports retry-after", () => {
    let t = 0;
    const l = new SlidingWindowLimiter(2, 10_000, () => t);
    expect(l.check("a").ok).toBe(true);
    expect(l.check("a").ok).toBe(true);
    const blocked = l.check("a");
    expect(blocked).toEqual({ ok: false, retryAfterSec: 10 });
    expect(l.check("b").ok).toBe(true);
    t = 10_001;
    expect(l.check("a").ok).toBe(true);
  });

  it("concurrency gate release is idempotent", () => {
    const g = new ConcurrencyGate(1);
    const r = g.tryAcquire()!;
    expect(g.tryAcquire()).toBeNull();
    r();
    r();
    expect(g.inUse).toBe(0);
  });

  it("uses the first x-forwarded-for address", () => {
    expect(clientKey(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientKey(new Headers({ "x-real-ip": "198.51.100.1" }))).toBe("198.51.100.1");
    expect(clientKey(new Headers())).toBe("unknown");
  });
});
