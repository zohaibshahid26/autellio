// Client-side event folding and SSE parsing, against the real recorded replays.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SseParser } from "@/lib/client/stream";
import { STEPS, conversation, initialRunView, keyMoments, progressOf, reduceRun, stopRun, stripRefs, type RunView } from "@/lib/client/runView";
import { sseFrame } from "@/lib/events/sse";
import type { AutellioEvent } from "@/lib/events/types";
import { relabelForReplay } from "@/lib/replay/player";

const presets = ["ford-escape-2022-fuel", "honda-crv-2018-engine", "mazda-cx30-2022-control"];
const load = (id: string) => JSON.parse(readFileSync(join(process.cwd(), "data", "replays", `${id}.json`), "utf8")) as { events: AutellioEvent[]; caseFile: { verdict: { level: string }; skeptic: { objections: unknown[] } } };
const fold = (events: AutellioEvent[]) => events.reduce<RunView>(reduceRun, initialRunView());

describe("run view over the real replays", () => {
  it.each(presets)("%s folds to a finished run that matches its case file", (id) => {
    const r = load(id);
    const view = fold(r.events.map(relabelForReplay));
    expect(view.phase).toBe("done");
    expect(view.mode).toBe("replay");
    expect(view.current).toBeNull();
    expect(view.verdict?.level).toBe(r.caseFile.verdict.level);
    expect(view.objections).toHaveLength(r.caseFile.skeptic.objections.length);
    expect(view.caseFile).not.toBeNull();
    // Every step ends in a terminal state; none is left "running" or "pending".
    for (const s of view.steps) expect(["done", "skipped", "failed"]).toContain(s.status);
    expect(progressOf(view)).toEqual({ done: STEPS.length, total: STEPS.length, currentName: null });
    // The pivot decision and the plan are attached to their steps.
    expect(view.steps.find((s) => s.state === "S4")!.lines.some((l) => l.kind === "plan")).toBe(true);
    expect(view.steps.find((s) => s.state === "S7")!.lines.some((l) => l.kind === "pivot")).toBe(true);
    expect(view.budget.calls).toBeGreaterThan(0);
  });

  it("attaches tool results to the tool call that produced them", () => {
    const view = fold(load("ford-escape-2022-fuel").events);
    const tools = view.steps.flatMap((s) => s.lines.filter((l) => l.kind === "tool"));
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) expect(t.kind === "tool" && t.ok !== undefined).toBe(true);
  });

  it("counts gate passes and records failures on the step that ran them", () => {
    const view = fold(load("honda-crv-2018-engine").events);
    const s5 = view.steps.find((s) => s.state === "S5")!;
    expect(s5.gatesPassed).toBeGreaterThan(0); // Reader quotes checked by G3
    const s10 = view.steps.find((s) => s.state === "S10")!;
    expect(s10.gatesPassed + s10.gatesFailed).toBeGreaterThan(0);
  });

  it("stopping marks the running step as skipped and leaves the rest", () => {
    const events = load("mazda-cx30-2022-control").events.slice(0, 20);
    const stopped = stopRun(fold(events));
    expect(stopped.phase).toBe("stopped");
    expect(stopped.steps.some((s) => s.status === "running")).toBe(false);
  });

  it("a run.error shows the error and its replay link", () => {
    const e = { seq: 2, t: 1, actor: "code", type: "run.error", payload: { code: "LIVE_DISABLED", message: "off", recoverable: true, replayUrl: "/case/x?mode=replay" } } as AutellioEvent;
    const view = reduceRun(reduceRun(initialRunView(), load("mazda-cx30-2022-control").events[0]), e);
    expect(view.phase).toBe("error");
    expect(view.error).toEqual({ code: "LIVE_DISABLED", message: "off", replayUrl: "/case/x?mode=replay" });
  });
});

describe("SSE parser (browser side)", () => {
  it("reassembles frames split across arbitrary chunk boundaries and skips heartbeats", () => {
    const events = load("ford-escape-2022-fuel").events.slice(0, 30);
    const text = events.map(sseFrame).join(": hb\n\n");
    for (const size of [1, 7, 64, 1000]) {
      const p = new SseParser();
      const got: AutellioEvent[] = [];
      for (let i = 0; i < text.length; i += size) got.push(...p.push(text.slice(i, i + size)));
      expect(got.map((e) => e.seq)).toEqual(events.map((e) => e.seq));
    }
  });

  it("handles CRLF line endings and ignores a malformed frame", () => {
    const p = new SseParser();
    const good = sseFrame(load("mazda-cx30-2022-control").events[0]).replace(/\n/g, "\r\n");
    expect(p.push("data: {not json}\n\n" + good)).toHaveLength(1);
  });
});

describe("key moments", () => {
  it("tells each recorded run's agentic story in order, from the folded state only", () => {
    for (const id of presets) {
      const r = load(id);
      const m = keyMoments(fold(r.events.map(relabelForReplay)));
      const keys = m.map((x) => x.key);
      expect(keys[0]).toBe("plan");
      expect(keys).toContain("skeptic");
      expect(keys[keys.length - 1]).toBe("verdict");
      // Every line is plain text with no percentages or arrows.
      for (const x of m) expect(x.text).not.toMatch(/%|→/);
    }
  });

  it("says when the Skeptic lowered the verdict below what the checks supported", () => {
    const r = load("ford-escape-2022-fuel");
    const view = fold(r.events.map(relabelForReplay));
    const v = keyMoments(view).find((x) => x.key === "verdict")!;
    if (r.caseFile.verdict.level === "WATCH") expect(v.text).toMatch(/^Set the verdict to Watch\./);
    expect(v.actor).toBe("Code");
  });

  it("is empty before a run starts", () => {
    expect(keyMoments(initialRunView())).toEqual([]);
  });
});

describe("agent conversation", () => {
  it("tells each run as a chat in step order, with every agent speaking", () => {
    for (const id of presets) {
      const msgs = conversation(fold(load(id).events.map(relabelForReplay)));
      const actors = new Set(msgs.map((m) => m.actor));
      for (const a of ["Investigator", "Reader", "Code", "Skeptic"] as const) expect(actors.has(a)).toBe(true);
      expect(msgs[0].key).toBe("plan");
      expect(msgs[msgs.length - 1].key).toBe("verdict");
      // No evidence ids or raw hypothesis ids leak into the readable feed.
      for (const m of msgs) for (const t of [m.text, ...(m.bullets ?? [])]) expect(t).not.toMatch(/\bE-\d{3}\b|\bH\d\b|,\s*\)/);
      expect(new Set(msgs.map((m) => m.key)).size).toBe(msgs.length);
    }
  });

  it("names cars in Skeptic rechecks from the vehicles in the run, never guessed", () => {
    const msgs = conversation(fold(load("honda-crv-2018-engine").events.map(relabelForReplay)));
    const rechecks = msgs.filter((m) => m.text.startsWith("Let me recheck"));
    expect(rechecks.length).toBeGreaterThan(0);
    for (const m of rechecks) expect(m.text).toMatch(/for the 201[789] Honda CR-V\.$/);
  });

  it("grows as events arrive: partway through a run it has fewer messages and no verdict", () => {
    const events = load("ford-escape-2022-fuel").events.map(relabelForReplay);
    const partial = conversation(fold(events.slice(0, Math.floor(events.length / 2))));
    expect(partial.find((m) => m.key === "verdict")).toBeUndefined();
    expect(partial.length).toBeLessThan(conversation(fold(events)).length);
  });

  it("stripRefs removes ledger ids without leaving empty brackets", () => {
    expect(stripRefs("Complaints (E-001) continue (E-067..E-072) after the fix (e.g., fuel, E-002).")).toBe("Complaints continue after the fix (e.g., fuel).");
    expect(stripRefs("This supports H1 and H3.")).toBe("This supports idea 1 and idea 3.");
  });
});
