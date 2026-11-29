/**
 * Best-effort, in-memory request limits (ARCHITECTURE §8). Fluid Compute reuses
 * instances, so these are useful but not global; the LiteLLM key's own budget is
 * the hard backstop.
 */
import { RATE_LIMITS } from "./config";

const MAX_TRACKED_KEYS = 10_000;

export type LimitResult = { ok: true } | { ok: false; retryAfterSec: number };

export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Records the hit if allowed. */
  check(key: string): LimitResult {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((s) => t - s < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((this.windowMs - (t - recent[0])) / 1000)) };
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > MAX_TRACKED_KEYS) this.prune(t);
    return { ok: true };
  }

  private prune(t: number) {
    for (const [k, v] of this.hits) if (v.every((s) => t - s >= this.windowMs)) this.hits.delete(k);
    while (this.hits.size > MAX_TRACKED_KEYS) this.hits.delete(this.hits.keys().next().value as string);
  }
}

export class ConcurrencyGate {
  private active = 0;
  constructor(readonly max: number) {}

  /** Returns a release function, or null if the gate is full. Release is idempotent. */
  tryAcquire(): (() => void) | null {
    if (this.active >= this.max) return null;
    this.active++;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.active--;
      }
    };
  }

  get inUse(): number {
    return this.active;
  }
}

/** First address in x-forwarded-for (set by Vercel), else x-real-ip, else "unknown". */
export function clientKey(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || headers.get("x-real-ip")?.trim() || "unknown";
}

export const liveRunLimiter = new SlidingWindowLimiter(RATE_LIMITS.LIVE_RUNS_PER_HOUR_PER_IP, 60 * 60_000);
export const replayLimiter = new SlidingWindowLimiter(RATE_LIMITS.REPLAY_REQUESTS_PER_MIN_PER_IP, 60_000);
export const liveConcurrency = new ConcurrencyGate(RATE_LIMITS.LIVE_CONCURRENCY_PER_INSTANCE);
