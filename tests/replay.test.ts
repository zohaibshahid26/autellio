// PLAN check 4.7 (replay files valid) plus playback timing and labeling.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROMPT_VERSION, REPLAY } from "@/lib/config";
import { parseSpeed, playbackDelay, playReplay, relabelForReplay } from "@/lib/replay/player";
import { validateReplay, type ReplayFile } from "@/lib/replay/schema";
import { loadReplay } from "@/lib/replay/store";

const DIR = join(process.cwd(), "data", "replays");
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const presets = JSON.parse(readFileSync(join(process.cwd(), "data", "presets.json"), "utf8")).presets as { id: string }[];

describe("bundled replay files (check 4.7)", () => {
  it("has one replay per preset", () => {
    expect(files.sort()).toEqual(presets.map((p) => `${p.id}.json`).sort());
  });

  it.each(files)("%s validates against the schema and the current prompt version", (file) => {
    const json = JSON.parse(readFileSync(join(DIR, file), "utf8"));
    const r = validateReplay(json, file.replace(/\.json$/, ""));
    expect(r.ok ? "ok" : r.reason).toBe("ok");
    expect(json.promptVersion).toBe(PROMPT_VERSION);
  });

  it.each(files)("%s stayed within every cap and was reviewed by the Skeptic", (file) => {
    const { caseFile } = JSON.parse(readFileSync(join(DIR, file), "utf8"));
    for (const [cap, v] of Object.entries(caseFile.caps as Record<string, { used: number; limit: number }>)) {
      expect(v.used, cap).toBeLessThanOrEqual(v.limit);
    }
    expect(caseFile.skeptic.reviewed).toBe(true);
  });

  it("loads through the store (cached, validated)", () => {
    for (const p of presets) expect(loadReplay(p.id).ok).toBe(true);
    expect(loadReplay("nope").ok).toBe(false);
    expect(loadReplay("../secrets").ok).toBe(false);
  });
});

describe("replay schema rejects malformed files", () => {
  const good = JSON.parse(readFileSync(join(DIR, files[0]), "utf8"));
  const mutate = (fn: (r: ReplayFile) => void) => {
    const copy = structuredClone(good);
    fn(copy);
    return validateReplay(copy);
  };
  it("rejects a stale prompt version", () => expect(mutate((r) => (r.promptVersion = "v0")).ok).toBe(false));
  it("rejects out-of-order seq", () => expect(mutate((r) => (r.events[3].seq = 99)).ok).toBe(false));
  it("rejects time going backwards", () => expect(mutate((r) => (r.events[5].t = -1)).ok).toBe(false));
  it("rejects a missing terminal event", () => expect(mutate((r) => r.events.pop()).ok).toBe(false));
  it("rejects a presetId mismatch", () => expect(validateReplay(good, "someone-else").ok).toBe(false));
});

describe("playback", () => {
  it("parses speed 1, 2, 4 and falls back to 1", () => {
    expect([parseSpeed("1"), parseSpeed("2"), parseSpeed("4"), parseSpeed("8"), parseSpeed(null), parseSpeed("x")]).toEqual([1, 2, 4, 1, 1, 1]);
  });

  it("divides recorded gaps by speed and caps long gaps at 2.5 s", () => {
    expect(playbackDelay(0, 1_000, 1)).toBe(1_000);
    expect(playbackDelay(0, 1_000, 4)).toBe(250);
    expect(playbackDelay(0, 20_000, 1)).toBe(REPLAY.MAX_GAP_MS);
    expect(playbackDelay(500, 100, 1)).toBe(0);
  });

  it("relabels mode as replay and changes nothing else", () => {
    const r = loadReplay(presets[0].id);
    if (!r.ok) throw new Error(r.reason);
    const started = relabelForReplay(r.replay.events[0]);
    expect(started.type === "run.started" && started.payload.mode).toBe("replay");
    const done = relabelForReplay(r.replay.events.at(-1)!);
    expect(done.type === "run.completed" && done.payload.caseFile.mode).toBe("replay");
    const middle = r.replay.events[5];
    expect(relabelForReplay(middle)).toBe(middle);
  });

  it("plays every event in order with the computed delays (fake clock)", async () => {
    const r = loadReplay(presets[0].id);
    if (!r.ok) throw new Error(r.reason);
    const delays: number[] = [];
    const sent: number[] = [];
    const n = await playReplay(r.replay, { speed: 4, send: (e) => sent.push(e.seq), sleep: async (ms) => void delays.push(ms) });
    expect(n).toBe(r.replay.events.length);
    expect(sent).toEqual(r.replay.events.map((e) => e.seq));
    expect(Math.max(...delays)).toBeLessThanOrEqual(REPLAY.MAX_GAP_MS);
    // Total playback at 4× fits comfortably in the 60-second demo.
    expect(delays.reduce((a, b) => a + b, 0)).toBeLessThan(60_000);
  });

  it("stops when aborted, without a terminal event", async () => {
    const r = loadReplay(presets[0].id);
    if (!r.ok) throw new Error(r.reason);
    const ac = new AbortController();
    const types: string[] = [];
    await playReplay(r.replay, {
      speed: 4,
      signal: ac.signal,
      sleep: async () => {},
      send: (e) => {
        types.push(e.type);
        if (types.length === 5) ac.abort();
      },
    });
    expect(types).toHaveLength(5);
    expect(types).not.toContain("run.completed");
  });
});
