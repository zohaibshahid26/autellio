/**
 * Framework-free handlers for searching any car and checking it (ARCHITECTURE §2, §6):
 *   GET /api/vehicles                     model years with NHTSA complaint data (1995 on)
 *   GET /api/vehicles?year=Y              makes for that year
 *   GET /api/vehicles?year=Y&make=M       models for that make and year
 *   GET /api/quick-check?year=&make=&model=   the code-only quick check of that car
 * Bundled cars are answered from their snapshots with no network. Any other car is fetched from NHTSA
 * (cleaned, redacted, cached), behind the custom-vehicles flag. No LLM is ever called here.
 */
import { quickCheck, type QuickReport } from "../client/quickCheck";
import type { VehicleData } from "../defectMath/types";
import type { ErrorCode } from "../events/types";
import { normalizeVehicle, NAME_RE, type LiveVehicle } from "../nhtsa/live-core";
import { vehicleKey, type VehicleRef } from "../nhtsa/types";
import { clientKey, type SlidingWindowLimiter } from "../ratelimit";

export interface CarSearchDeps {
  isEnabled: () => boolean;
  limiter: SlidingWindowLimiter;
  makes: (year: number) => Promise<string[]>;
  models: (year: number, make: string) => Promise<string[]>;
  /** Bundled data for a car (snapshot), or null. */
  bundled: (v: VehicleRef) => VehicleData | null;
  /** Bundled comparison cars (adjacent years and curated sister cars), base excluded. */
  bundledOthers: (v: VehicleRef) => VehicleData[];
  bundledDate: (v: VehicleRef) => string;
  /** Live NHTSA data for a car and its adjacent years, base first; null when NHTSA has none. */
  liveFamily: (v: VehicleRef) => Promise<LiveVehicle[] | null>;
  now?: () => Date;
}

const json = (body: unknown, status = 200, cache = "no-store") => Response.json(body, { status, headers: { "Cache-Control": cache } });
const err = (status: number, code: ErrorCode, message: string) => json({ code, message }, status);
const CATALOG_CACHE = "public, max-age=600, s-maxage=86400, stale-while-revalidate=604800";

function gate(request: Request, deps: CarSearchDeps): Response | null {
  if (!deps.isEnabled()) return err(503, "DATA_UNAVAILABLE", "Searching any car is switched off right now. Start from a recorded investigation below.");
  const rate = deps.limiter.check(clientKey(request.headers));
  if (!rate.ok) return err(429, "RATE_LIMITED", "Too many searches. Try again in a moment.");
  return null;
}

export async function handleVehicles(request: Request, deps: CarSearchDeps): Promise<Response> {
  const blocked = gate(request, deps);
  if (blocked) return blocked;
  const q = new URL(request.url).searchParams;
  const current = (deps.now?.() ?? new Date()).getUTCFullYear();
  const yearText = q.get("year");
  if (!yearText) {
    const years: number[] = [];
    for (let y = current + 1; y >= 1995; y--) years.push(y);
    return json({ years }, 200, CATALOG_CACHE);
  }
  const year = Number(yearText);
  if (!Number.isInteger(year) || year < 1995 || year > current + 1) return err(400, "BAD_INPUT", "Pick a model year from 1995 on.");
  const make = (q.get("make") ?? "").trim().toUpperCase();
  try {
    if (!make) return json({ year, makes: await deps.makes(year) }, 200, CATALOG_CACHE);
    if (!NAME_RE.test(make)) return err(400, "BAD_INPUT", "Pick a make from the list.");
    return json({ year, make, models: await deps.models(year, make) }, 200, CATALOG_CACHE);
  } catch {
    return err(503, "DATA_UNAVAILABLE", "NHTSA isn't responding right now. Try again in a moment.");
  }
}

export interface QuickCheckResult {
  report: QuickReport;
  vehicle: VehicleRef;
  dataSnapshotDate: string;
  source: "bundled" | "live";
}

export async function handleQuickCheck(request: Request, deps: CarSearchDeps): Promise<Response> {
  const q = new URL(request.url).searchParams;
  const current = (deps.now?.() ?? new Date()).getUTCFullYear();
  const v = normalizeVehicle(q.get("make") ?? "", q.get("model") ?? "", Number(q.get("year")), current);
  if (!v) return err(400, "BAD_INPUT", "Pick a year, make and model from the lists.");
  // Bundled cars need no network and work even with live search switched off.
  const base = deps.bundled(v);
  if (base) {
    const body: QuickCheckResult = { report: quickCheck(vehicleKey(v), base, deps.bundledOthers(v)), vehicle: v, dataSnapshotDate: deps.bundledDate(v), source: "bundled" };
    return json(body);
  }
  const blocked = gate(request, deps);
  if (blocked) return blocked;
  let family: LiveVehicle[] | null;
  try {
    family = await deps.liveFamily(v);
  } catch {
    return err(503, "DATA_UNAVAILABLE", "NHTSA isn't responding right now. Try again in a moment.");
  }
  if (!family) return err(404, "DATA_UNAVAILABLE", "NHTSA has no complaints or recalls for that car.");
  const [first, ...rest] = family;
  const body: QuickCheckResult = {
    report: quickCheck(vehicleKey(v), first.data, rest.map((x) => x.data)),
    vehicle: v,
    dataSnapshotDate: first.fetchedAt,
    source: "live",
  };
  return json(body);
}
