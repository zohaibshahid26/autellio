/**
 * Live NHTSA data for any car (ARCHITECTURE §6, path 2). Fetches the complaints and recalls endpoints,
 * runs the same ingest and redaction as the bundled snapshots (VINs dropped, personal data redacted)
 * and keeps the result in a per-instance cache. Also lists model years, makes and models for search.
 *
 * Framework-free and testable: the HTTP call is injected. `live.ts` wires the real fetch, server-only.
 */
import type { VehicleData } from "../defectMath/types";
import { buildSnapshot } from "../ingest";
import { complaintsUrl, recallsUrl, vehicleKey, type RawComplaintsResponse, type RawRecallsResponse, type VehicleRef } from "./types";

export const LIVE_LIMITS = {
  TIMEOUT_MS: 8_000,
  /** Attempts per request: 1 plus at most 2 retries. */
  ATTEMPTS: 3,
  CACHE_MAX: 60,
  CACHE_TTL_MS: 6 * 60 * 60 * 1000,
  /** Adjacent model years fetched for comparison (base ±1, ±2). */
  YEAR_OFFSETS: [-1, 1, -2, 2],
} as const;

/** Make and model names the rest of the app accepts (the investigate input schema). */
export const NAME_RE = /^[A-Z0-9 -]{2,30}$/;

export type FetchJson = (url: string, signal: AbortSignal) => Promise<unknown>;

export interface LiveVehicle {
  data: VehicleData;
  /** ISO date the data was fetched. */
  fetchedAt: string;
}

type Entry<T> = { at: number; value: T };

/** Normalized car input, or null when it isn't a name the app can investigate. */
export function normalizeVehicle(make: string, model: string, year: number, currentYear: number): VehicleRef | null {
  const m = make.trim().toUpperCase().replace(/\s+/g, " ");
  const o = model.trim().toUpperCase().replace(/\s+/g, " ");
  if (!NAME_RE.test(m) || !NAME_RE.test(o)) return null;
  if (!Number.isInteger(year) || year < 1995 || year > currentYear + 1) return null;
  return { make: m, model: o, modelYear: year };
}

export class LiveNhtsa {
  private readonly cache = new Map<string, Entry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly fetchJson: FetchJson,
    private readonly now: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** One JSON request with a timeout and at most 2 retries (jittered backoff). */
  private async get(url: string): Promise<unknown> {
    let last: unknown;
    for (let attempt = 1; attempt <= LIVE_LIMITS.ATTEMPTS; attempt++) {
      try {
        return await this.fetchJson(url, AbortSignal.timeout(LIVE_LIMITS.TIMEOUT_MS));
      } catch (e) {
        last = e;
        if (attempt < LIVE_LIMITS.ATTEMPTS) await this.sleep(attempt === 1 ? 500 : 1500);
      }
    }
    throw last instanceof Error ? last : new Error("NHTSA request failed");
  }

  /** Cached, de-duplicated computation per key (concurrent callers share one request). */
  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < LIVE_LIMITS.CACHE_TTL_MS) return hit.value as T;
    const running = this.inflight.get(key);
    if (running) return running as Promise<T>;
    const p = load()
      .then((value) => {
        this.cache.set(key, { at: this.now(), value });
        if (this.cache.size > LIVE_LIMITS.CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  /** Clean data for one car-year, or null when NHTSA has no complaints and no recalls for it. */
  vehicle(v: VehicleRef): Promise<LiveVehicle | null> {
    return this.cached(`vehicle:${vehicleKey(v)}`, async () => {
      const [rc, rr] = await Promise.all([this.get(complaintsUrl(v)), this.get(recallsUrl(v))]);
      const fetchedAt = new Date(this.now()).toISOString();
      const snap = buildSnapshot(v, rc as RawComplaintsResponse, rr as RawRecallsResponse, fetchedAt);
      if (snap.complaints.length === 0 && snap.recalls.length === 0) return null;
      return { data: { vehicle: v, complaints: snap.complaints, recalls: snap.recalls }, fetchedAt: fetchedAt.slice(0, 10) };
    });
  }

  /** The car plus whichever adjacent model years NHTSA has data for, base first. Null if the car has none. */
  async family(v: VehicleRef): Promise<LiveVehicle[] | null> {
    const base = await this.vehicle(v);
    if (!base) return null;
    const others = await Promise.all(
      LIVE_LIMITS.YEAR_OFFSETS.map((d) => this.vehicle({ ...v, modelYear: v.modelYear + d }).catch(() => null)),
    );
    return [base, ...others.filter((x): x is LiveVehicle => x !== null)];
  }

  /** Cached data only (no network): for code paths that must stay synchronous. */
  peek(v: VehicleRef): LiveVehicle | null {
    const hit = this.cache.get(`vehicle:${vehicleKey(v)}`);
    return hit && this.now() - hit.at < LIVE_LIMITS.CACHE_TTL_MS ? (hit.value as LiveVehicle | null) : null;
  }

  /** Makes with complaint data for a model year, sorted. */
  makes(year: number): Promise<string[]> {
    return this.cached(`makes:${year}`, async () => {
      const r = (await this.get(`https://api.nhtsa.gov/products/vehicle/makes?modelYear=${year}&issueType=c`)) as { results?: { make?: string }[] };
      return uniqueNames((r.results ?? []).map((x) => x.make));
    });
  }

  /**
   * Models of a make for a model year, sorted. NHTSA's "models with complaints" list is incomplete (for
   * 2017 Honda it leaves out the CR-V, which has hundreds of complaints), so it is merged with NHTSA's vPIC
   * catalogue of every model. A model with no complaints still gets a clear "no data" from the quick check.
   */
  models(year: number, make: string): Promise<string[]> {
    return this.cached(`models:${year}:${make}`, async () => {
      const q = new URLSearchParams({ modelYear: String(year), make, issueType: "c" });
      const vpic = `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}?format=json`;
      const [complaints, catalogue] = await Promise.all([
        this.get(`https://api.nhtsa.gov/products/vehicle/models?${q}`).catch(() => null) as Promise<{ results?: { model?: string }[] } | null>,
        this.get(vpic).catch(() => null) as Promise<{ Results?: { Model_Name?: string }[] } | null>,
      ]);
      if (!complaints && !catalogue) throw new Error("NHTSA model lists unavailable");
      return uniqueNames([...(complaints?.results ?? []).map((x) => x.model), ...(catalogue?.Results ?? []).map((x) => x.Model_Name)]);
    });
  }
}

/** Distinct, upper-cased names the app can accept, sorted. */
export function uniqueNames(names: (string | undefined)[]): string[] {
  const out = new Set<string>();
  for (const n of names) {
    const v = (n ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    if (NAME_RE.test(v)) out.add(v);
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}
