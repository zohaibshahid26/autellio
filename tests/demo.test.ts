// Landing-page demo timeline (DESIGN §6.20): built only from the recorded replay events.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { conversation, initialRunView, reduceRun } from "@/lib/client/runView";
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
    expect(d.verdict).toBe("WATCH");
    expect(d.frames.at(-1)!.step).toBe(d.totalSteps);
    expect(d.counts.Skeptic).toBeGreaterThan(0);
  });

  it("totals add up from the inputs", () => {
    expect(dataTotals([{ complaints: 3, recalls: 1 }, { complaints: 4, recalls: 0 }])).toEqual({ cars: 2, complaints: 7, recalls: 1 });
  });
});
