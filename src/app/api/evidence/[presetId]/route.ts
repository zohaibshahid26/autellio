// GET /api/evidence/{presetId}?odi=…|campaign=… — one redacted complaint excerpt or one recall, for the
// excerpt drawer. {presetId} is a case id, a bundled car's snapshot key, or "live" with
// ?year=&make=&model= for a searched car (fetched from NHTSA, cached). Read-only, no LLM.
import { connection } from "next/server";
import { handleEvidence } from "@/lib/api/handlers";
import { isCustomVehiclesEnabled } from "@/lib/config";
import { familyVehicles, findPreset, findVehicleByKey, hasVehicle, loadVehicle } from "@/lib/data/snapshots";
import { TEXT_LIMITS, truncate } from "@/lib/ingest/redact";
import { LIVE_LIMITS, normalizeVehicle } from "@/lib/nhtsa/live-core";
import { liveNhtsa } from "@/lib/nhtsa/live";
import type { VehicleRef } from "@/lib/nhtsa/types";
import { replayLimiter } from "@/lib/ratelimit";

function liveVehicle(q: URLSearchParams): VehicleRef | null {
  if (!isCustomVehiclesEnabled()) return null;
  return normalizeVehicle(q.get("make") ?? "", q.get("model") ?? "", Number(q.get("year")), new Date().getUTCFullYear());
}

export async function GET(request: Request, { params }: { params: Promise<{ presetId: string }> }): Promise<Response> {
  await connection();
  const { presetId } = await params;
  if (presetId === "live") {
    const v = liveVehicle(new URL(request.url).searchParams);
    // Warm this instance's cache, so the synchronous lookup below can find the records.
    if (v && !hasVehicle(v)) await liveNhtsa.family(v).catch(() => null);
  }
  return handleEvidence(request, presetId, {
    findPreset,
    findVehicleByKey,
    liveVehicle,
    familyVehicles: (b) => {
      const out = familyVehicles(b);
      for (const d of LIVE_LIMITS.YEAR_OFFSETS) {
        const y = { ...b, modelYear: b.modelYear + d };
        if (!out.some((x) => x.modelYear === y.modelYear && x.make === y.make && x.model === y.model) && liveNhtsa.peek(y)) out.push(y);
      }
      return out;
    },
    loadVehicle: (v) => loadVehicle(v) ?? liveNhtsa.peek(v)?.data ?? null,
    limiter: replayLimiter,
    excerpt: (t) => truncate(t, TEXT_LIMITS.DISPLAY),
  });
}
