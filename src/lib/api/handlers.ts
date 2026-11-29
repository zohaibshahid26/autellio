/**
 * Framework-free request handlers behind the API routes (ARCHITECTURE §3, §7,
 * §8). Route files stay thin; these take plain Request objects and injected
 * dependencies, so they're unit-testable without Next.js or the network.
 */
import { z } from "zod";
import type { LlmPort } from "../agents/port";
import { isComponentGroup, type ComponentGroup } from "../ingest/components";
import type { SiblingPair } from "../defectMath/menu";
import type { VehicleData } from "../defectMath/types";
import { SSE_HEADERS, sseStream } from "../events/sse";
import type { ErrorCode } from "../events/types";
import type { VehicleRef } from "../nhtsa/types";
import { runInvestigation } from "../orchestrator/run";
import { parseSpeed, playReplay } from "../replay/player";
import type { ReplayFile } from "../replay/schema";
import { clientKey, type ConcurrencyGate, type SlidingWindowLimiter } from "../ratelimit";

const MAX_BODY_BYTES = 4_096;

export function replayUrlFor(presetId: string): string {
  return `/case/${presetId}?mode=replay`;
}

function jsonError(status: number, code: ErrorCode, message: string, extra: Record<string, unknown> = {}): Response {
  return Response.json({ code, message, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
}

// ---------------------------------------------------------------------------
// POST /api/investigate
// ---------------------------------------------------------------------------
const NAME = z
  .string()
  .trim()
  .min(2)
  .max(30)
  .regex(/^[A-Za-z0-9 -]+$/)
  .transform((s) => s.toUpperCase());

export function investigateInputSchema(currentYear: number) {
  return z.union([
    z
      .object({
        presetId: z.string().regex(/^[a-z0-9-]{1,64}$/),
        mode: z.literal("live"),
      })
      .strict(),
    z
      .object({
        make: NAME,
        model: NAME,
        modelYear: z.number().int().min(1995).max(currentYear + 1),
        focusComponent: z.string().refine(isComponentGroup).optional(),
        mode: z.literal("live"),
      })
      .strict(),
  ]);
}

export interface PresetInfo {
  id: string;
  vehicle: VehicleRef;
  focusComponent: ComponentGroup;
}

export interface InvestigateDeps {
  isLiveEnabled: () => boolean;
  isCustomVehiclesEnabled: () => boolean;
  isBudgetExhausted: () => boolean;
  getLlm: () => LlmPort;
  findPreset: (id: string) => PresetInfo | null;
  loadVehicle: (v: VehicleRef) => VehicleData | null;
  hasVehicle: (v: VehicleRef) => boolean;
  siblings: () => readonly SiblingPair[];
  snapshotDate: (v: VehicleRef) => string;
  concurrency: ConcurrencyGate;
  /**
   * Fetch a car that has no bundled data (and its adjacent years) from NHTSA, so loadVehicle and
   * hasVehicle can serve it. Resolves false when NHTSA has nothing for it. Only called when the
   * custom-vehicles flag is on and the live-run gate has passed.
   */
  prepareVehicle?: (v: VehicleRef) => Promise<boolean>;
  now?: () => Date;
}

function stampOf(d: Date): string {
  return d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

export async function handleInvestigate(request: Request, deps: InvestigateDeps): Promise<Response> {
  const now = deps.now ?? (() => new Date());

  // S0 VALIDATE
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return jsonError(400, "BAD_INPUT", "Request body is too large.", { field: "body" });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError(400, "BAD_INPUT", "Request body must be JSON.", { field: "body" });
  }
  if (body && typeof body === "object" && (body as { mode?: unknown }).mode === "replay") {
    const id = (body as { presetId?: unknown }).presetId;
    return jsonError(400, "BAD_INPUT", "Replays are served by GET /api/replay/{presetId}.", {
      field: "mode",
      ...(typeof id === "string" ? { replayUrl: replayUrlFor(id) } : {}),
    });
  }
  const parsed = investigateInputSchema(now().getUTCFullYear()).safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonError(400, "BAD_INPUT", "Check the vehicle details and try again.", { field: issue.path.join(".") || "body" });
  }
  let vehicle: VehicleRef;
  let focus: ComponentGroup | null = null;
  let caseIdPrefix = "custom";
  let needsFetch = false;
  if ("presetId" in parsed.data) {
    const preset = deps.findPreset(parsed.data.presetId);
    if (!preset) return jsonError(400, "BAD_INPUT", "Unknown case.", { field: "presetId" });
    vehicle = preset.vehicle;
    focus = preset.focusComponent;
    caseIdPrefix = preset.id;
  } else {
    vehicle = { make: parsed.data.make, model: parsed.data.model, modelYear: parsed.data.modelYear };
    focus = (parsed.data.focusComponent as ComponentGroup | undefined) ?? null;
    // Any car with bundled NHTSA data can be investigated live. Any other car is fetched from NHTSA
    // first, which the custom-vehicles flag controls.
    if (!deps.hasVehicle(vehicle)) {
      if (!deps.isCustomVehiclesEnabled() || !deps.prepareVehicle) {
        return jsonError(400, "BAD_INPUT", "There's no bundled data for that car. Pick one from the list of cars.", { field: "make" });
      }
      needsFetch = true;
    }
  }
  const replayUrl = caseIdPrefix === "custom" ? undefined : replayUrlFor(caseIdPrefix);

  // S1 GATE_LIVE: kill switch, budget, per-instance concurrency. No passcode and no per-IP quota: judges
  // must be able to run it freely; the per-run caps and the key's own budget bound the spend.
  if (!deps.isLiveEnabled() || deps.isBudgetExhausted()) {
    return jsonError(503, "LIVE_DISABLED", "Live runs are switched off to protect the shared budget. Replays show the same investigation.", { replayUrl });
  }
  // A searched car: fetch its NHTSA data now (after the live gate, so a refused run costs no requests).
  if (needsFetch) {
    let ok = false;
    try {
      ok = (await deps.prepareVehicle?.(vehicle)) === true;
    } catch {
      ok = false;
    }
    if (!ok) {
      return jsonError(503, "DATA_UNAVAILABLE", "NHTSA has no complaints or recalls for that car, or isn't responding right now. Try again, or pick another car.");
    }
  }
  // Create the client before streaming, so a missing gateway config is a clean 503, not an empty stream.
  let llm: LlmPort;
  try {
    llm = deps.getLlm();
  } catch {
    return jsonError(503, "LIVE_DISABLED", "Live runs aren't configured on this deployment. Replays still work.", { replayUrl });
  }
  const release = deps.concurrency.tryAcquire();
  if (!release) {
    return jsonError(429, "RATE_LIMITED", "Live runs are busy right now. Replay is available.", { retryAfterSec: 30, replayUrl });
  }

  const started = now();
  const stream = sseStream(
    async (send, signal) => {
      await runInvestigation(
        { vehicle, focusComponent: focus },
        {
          llm,
          loadVehicle: deps.loadVehicle,
          hasVehicle: deps.hasVehicle,
          siblings: deps.siblings(),
          isLiveEnabled: () => deps.isLiveEnabled() && !deps.isBudgetExhausted(),
          emit: send,
          dataSnapshotDate: deps.snapshotDate(vehicle),
          caseIdPrefix,
          stamp: stampOf(started),
          runId: `live-${stampOf(started)}-${Math.random().toString(36).slice(2, 8)}`,
          clock: () => Date.now(),
          signal,
          replayUrl,
        },
      );
    },
    { signal: request.signal, onClose: release },
  );
  return new Response(stream, { headers: SSE_HEADERS });
}

// ---------------------------------------------------------------------------
// GET /api/replay/{presetId}
// ---------------------------------------------------------------------------
export interface ReplayDeps {
  loadReplay: (presetId: string) => { ok: true; replay: ReplayFile } | { ok: false; reason: string };
  limiter: SlidingWindowLimiter;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export function handleReplay(request: Request, presetId: string, deps: ReplayDeps): Response {
  if (!/^[a-z0-9-]{1,64}$/.test(presetId)) return jsonError(400, "BAD_INPUT", "Unknown case.", { field: "presetId" });
  const rate = deps.limiter.check(clientKey(request.headers));
  if (!rate.ok) return jsonError(429, "RATE_LIMITED", "Too many replay requests. Try again shortly.", { retryAfterSec: rate.retryAfterSec });
  const loaded = deps.loadReplay(presetId);
  if (!loaded.ok) return jsonError(404, "BAD_INPUT", "There's no recorded investigation for this case.", { field: "presetId" });
  const speed = parseSpeed(new URL(request.url).searchParams.get("speed"));
  const stream = sseStream(
    async (send, signal) => {
      await playReplay(loaded.replay, { speed, send, signal, sleep: deps.sleep });
    },
    { signal: request.signal },
  );
  return new Response(stream, { headers: SSE_HEADERS });
}

// ---------------------------------------------------------------------------
// GET /api/evidence/{presetId}?odi=… | ?campaign=…
// One redacted complaint excerpt (≤ 600 chars) or one recall, from the preset's
// own vehicle family snapshots. Public NHTSA data, already redacted at ingest.
// ---------------------------------------------------------------------------
export interface EvidenceDeps {
  findPreset: (id: string) => PresetInfo | null;
  /** For path "live": the searched car named by ?year=&make=&model=, or null. */
  liveVehicle?: (q: URLSearchParams) => VehicleRef | null;
  /** A bundled car by its snapshot key (e.g. FORD_ESCAPE_2021), for live runs on any car. */
  findVehicleByKey?: (key: string) => VehicleRef | null;
  familyVehicles: (v: VehicleRef) => VehicleRef[];
  loadVehicle: (v: VehicleRef) => VehicleData | null;
  limiter: SlidingWindowLimiter;
  excerpt: (text: string) => string;
}

export function handleEvidence(request: Request, presetId: string, deps: EvidenceDeps): Response {
  // The path segment is a case id (lowercase), a bundled car's snapshot key (uppercase), or "live" for a
  // searched car named by query parameters.
  const isLive = presetId === "live";
  const isCase = !isLive && /^[a-z0-9-]{1,64}$/.test(presetId);
  const isCar = /^[A-Z0-9_-]{3,64}$/.test(presetId);
  if (!isLive && !isCase && !isCar) return jsonError(400, "BAD_INPUT", "Unknown case.", { field: "presetId" });
  const base = isLive
    ? (deps.liveVehicle?.(new URL(request.url).searchParams) ?? null)
    : isCase
      ? (deps.findPreset(presetId)?.vehicle ?? null)
      : (deps.findVehicleByKey?.(presetId) ?? null);
  if (!base) return jsonError(404, "BAD_INPUT", "Unknown case.", { field: "presetId" });
  const rate = deps.limiter.check(clientKey(request.headers));
  if (!rate.ok) return jsonError(429, "RATE_LIMITED", "Too many requests. Try again shortly.", { retryAfterSec: rate.retryAfterSec });
  const q = new URL(request.url).searchParams;
  const odi = q.get("odi");
  const campaign = q.get("campaign");
  const family = deps.familyVehicles(base).map(deps.loadVehicle).filter((d): d is VehicleData => d !== null);
  if (odi && /^\d{6,9}$/.test(odi)) {
    for (const d of family) {
      const c = d.complaints.find((x) => x.odi === odi);
      if (c) {
        return Response.json(
          {
            kind: "complaint",
            odi: c.odi,
            vehicle: d.vehicle,
            filedDate: c.filedDate,
            incidentDate: c.incidentDate,
            crash: c.crash,
            fire: c.fire,
            injuries: c.injuries,
            deaths: c.deaths,
            excerpt: deps.excerpt(c.narrative),
          },
          { headers: { "Cache-Control": "public, max-age=3600" } },
        );
      }
    }
  } else if (campaign && /^\d{2}[A-Z]\d{6}$/.test(campaign)) {
    for (const d of family) {
      const r = d.recalls.find((x) => x.campaign === campaign);
      if (r) {
        return Response.json(
          {
            kind: "recall",
            campaign: r.campaign,
            vehicle: d.vehicle,
            componentPath: r.componentPath,
            reportReceivedDate: r.reportReceivedDate,
            summary: deps.excerpt(r.summary),
            remedy: deps.excerpt(r.remedy),
            overTheAirUpdate: r.overTheAirUpdate,
          },
          { headers: { "Cache-Control": "public, max-age=3600" } },
        );
      }
    }
  } else {
    return jsonError(400, "BAD_INPUT", "Ask for one ODI number or one campaign number.", { field: "odi" });
  }
  return jsonError(404, "BAD_INPUT", "That record isn't in this case's data.", { field: odi ? "odi" : "campaign" });
}

// ---------------------------------------------------------------------------
// GET /api/health
// ---------------------------------------------------------------------------
export interface HealthDeps {
  isLiveEnabled: () => boolean;
  isBudgetExhausted: () => boolean;
  presets: () => (PresetInfo & { control: boolean })[];
  hasValidReplay: (id: string) => boolean;
  snapshotDate: (v: VehicleRef) => string;
  version: () => string;
}

export function handleHealth(deps: HealthDeps): Response {
  const presets = deps.presets().map((p) => ({
    id: p.id,
    vehicle: p.vehicle,
    focusComponent: p.focusComponent,
    control: p.control,
    hasReplay: deps.hasValidReplay(p.id),
  }));
  return Response.json(
    {
      liveEnabled: deps.isLiveEnabled() && !deps.isBudgetExhausted(),
      presets,
      dataSnapshotDate: presets[0] ? deps.snapshotDate(presets[0].vehicle) : null,
      version: deps.version(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
