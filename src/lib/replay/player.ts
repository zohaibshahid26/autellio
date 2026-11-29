/**
 * Replay playback (ARCHITECTURE §9): streams recorded events with their original
 * spacing, sped up by `speed` (1, 2, or 4) and with long gaps capped, so the
 * 60-second demo stays tight. Makes zero LLM and zero NHTSA calls.
 *
 * The only rewrites are honest labels: `mode` becomes "replay" in run.started
 * and in the final case file. Everything else is exactly as recorded.
 */
import { REPLAY } from "../config";
import type { AutellioEvent } from "../events/types";
import type { ReplayFile } from "./schema";

export type ReplaySpeed = (typeof REPLAY.SPEEDS)[number];

export function parseSpeed(raw: string | null): ReplaySpeed {
  const n = Number(raw);
  return (REPLAY.SPEEDS as readonly number[]).includes(n) ? (n as ReplaySpeed) : 1;
}

/** Delay before event i (ms): the recorded gap ÷ speed, capped at MAX_GAP_MS. */
export function playbackDelay(prevT: number, t: number, speed: number, maxGapMs: number = REPLAY.MAX_GAP_MS): number {
  return Math.min(Math.max(0, t - prevT) / speed, maxGapMs);
}

export function relabelForReplay(e: AutellioEvent): AutellioEvent {
  if (e.type === "run.started") return { ...e, payload: { ...e.payload, mode: "replay" } };
  if (e.type === "run.completed") return { ...e, payload: { ...e.payload, caseFile: { ...e.payload.caseFile, mode: "replay" } } };
  return e;
}

export interface PlayOptions {
  speed: number;
  send: (e: AutellioEvent) => void;
  signal?: AbortSignal;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  maxGapMs?: number;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });

/** Plays every event in order; stops early (without a terminal event) if aborted. Returns events sent. */
export async function playReplay(replay: ReplayFile, opts: PlayOptions): Promise<number> {
  const sleep = opts.sleep ?? defaultSleep;
  let prevT = replay.events[0]?.t ?? 0;
  let sent = 0;
  for (const e of replay.events) {
    if (opts.signal?.aborted) break;
    await sleep(playbackDelay(prevT, e.t, opts.speed, opts.maxGapMs), opts.signal);
    if (opts.signal?.aborted) break;
    opts.send(relabelForReplay(e));
    prevT = e.t;
    sent++;
  }
  return sent;
}
