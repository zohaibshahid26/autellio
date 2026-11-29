/**
 * Demo timeline for the landing-page simulation (DESIGN §6.20): a recorded run's events, folded step by
 * step, turned into the moments a viewer should see: who is working, which step, and each new line of
 * the agent conversation, with the recorded time it appeared. Pure: built from the replay file only.
 */
import type { AutellioEvent, Verdict } from "../events/types";
import { conversation, initialRunView, progressOf, reduceRun, STEPS, type ActorLabel, type ChatMessage } from "./runView";

export interface DemoFrame {
  /** Recorded time, in ms since the run started. */
  t: number;
  step: number;
  stepName: string | null;
  working: ActorLabel | null;
  /** The newest conversation line at this moment, if one appeared. */
  message: ChatMessage | null;
}

export interface DemoTimeline {
  frames: DemoFrame[];
  totalSteps: number;
  verdict: Verdict | null;
  downgradedBy: string[];
  /** Messages per actor in the finished run. */
  counts: Record<ActorLabel, number>;
}

export function demoTimeline(events: AutellioEvent[]): DemoTimeline {
  let view = initialRunView();
  let seen = 0;
  let lastStep = -1;
  const frames: DemoFrame[] = [];
  for (const e of events) {
    view = reduceRun(view, e);
    const chat = conversation(view);
    const p = progressOf(view);
    const working = STEPS.find((s) => s.state === view.current)?.actor ?? null;
    const fresh = chat.slice(seen);
    seen = chat.length;
    for (const m of fresh) frames.push({ t: e.t, step: p.done, stepName: p.currentName, working: m.actor, message: m });
    if (!fresh.length && p.done !== lastStep) frames.push({ t: e.t, step: p.done, stepName: p.currentName, working, message: null });
    lastStep = p.done;
  }
  // Lines can gain detail after they first appear (a car name arrives with its result): show each line in its final wording.
  const finalLines = new Map(conversation(view).map((m) => [m.key, m]));
  for (const f of frames) if (f.message) f.message = finalLines.get(f.message.key) ?? f.message;
  const counts: Record<ActorLabel, number> = { Investigator: 0, Reader: 0, Code: 0, Skeptic: 0 };
  for (const m of finalLines.values()) counts[m.actor]++;
  return { frames, totalSteps: STEPS.length, verdict: view.verdict?.level ?? null, downgradedBy: view.verdict?.downgradedBy ?? [], counts };
}

/** Totals across every bundled car, for the landing page's proof line. Computed, never typed in. */
export function dataTotals(cars: { complaints: number; recalls: number }[]): { cars: number; complaints: number; recalls: number } {
  return {
    cars: cars.length,
    complaints: cars.reduce((a, c) => a + c.complaints, 0),
    recalls: cars.reduce((a, c) => a + c.recalls, 0),
  };
}
