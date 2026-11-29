// Landing-page demo timeline (DESIGN §6.20): built only from the recorded replay events.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { conversation, handoffOf, initialRunView, reduceRun } from "@/lib/client/runView";
import { dataTotals, demoTimeline } from "@/lib/client/demo";
import type { AutellioEvent } from "@/lib/events/types";

const events = (id: string) => (JSON.parse(readFileSync(join(process.cwd(), "data", "replays", `${id}.json`), "utf8")) as { events: AutellioEvent[] }).events;

describe("demo timeline", () => {
  it("contains every conversation line once, in recorded time order, ending on the verdict", () => {
    const ev = events("ford-escape-2022-fuel");
    const d = demoTimeline(ev);
    const lines = d.frames.filter((f) => f.message).map((f) => f.message!.key);
    const final = conversation(ev.reduce(reduceRun, initialRunView())).map((m) => m.key);
    expect(new Set(lines)).toEqual(new Set(final));
    for (let i = 1; i < d.frames.length; i++) expect(d.frames[i].t).toBeGreaterThanOrEqual(d.frames[i - 1].t);
    const recorded = (JSON.parse(readFileSync(join(process.cwd(), "data", "replays", "ford-escape-2022-fuel.json"), "utf8")) as { caseFile: { verdict: { level: string } } }).caseFile.verdict.level;
    expect(d.verdict).toBe(recorded);
    expect(d.frames.at(-1)!.step).toBe(d.totalSteps);
    expect(d.counts.Skeptic).toBeGreaterThan(0);
  });

  it("records real handoffs: each frame's `from` is the previous different actor, and the run passes work through every agent", () => {
    const d = demoTimeline(events("ford-escape-2022-fuel"));
    let shown: string | null = null;
    let prev: string | null = null;
    const pairs = new Set<string>();
    for (const f of d.frames) {
      if (f.working && f.working !== shown) {
        prev = shown;
        shown = f.working;
      }
      expect(f.from).toBe(prev);
      if (f.from && f.working && f.from !== f.working) pairs.add(`${f.from}>${f.working}`);
    }
    expect(pairs.has("Investigator>Reader") || pairs.has("Code>Reader")).toBe(true);
    expect([...pairs].some((p) => p.endsWith(">Skeptic"))).toBe(true);
  });

  it("handoffOf names the working actor and the last different actor that finished a step, mid-run", () => {
    const ev = events("ford-escape-2022-fuel");
    // Fold until the Reader is working (S5): the plan (Investigator, S4) handed work over.
    let view = initialRunView();
    for (const e of ev) {
      view = reduceRun(view, e);
      if (view.current === "S5") break;
    }
    expect(handoffOf(view)).toEqual({ working: "Reader", from: "Investigator" });
    expect(handoffOf(initialRunView())).toEqual({ working: null, from: null });
  });

  it("totals add up from the inputs", () => {
    expect(dataTotals([{ complaints: 3, recalls: 1 }, { complaints: 4, recalls: 0 }])).toEqual({ cars: 2, complaints: 7, recalls: 1 });
  });
});
