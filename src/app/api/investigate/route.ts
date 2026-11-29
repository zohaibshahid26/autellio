// POST /api/investigate — one live, capped investigation streamed as SSE.
// Guarded by input validation, the kill switch, an optional shared passcode, the budget auto-disable, a
// per-IP rate limit, and per-instance concurrency (ARCHITECTURE §3, §8).
import { handleInvestigate } from "@/lib/api/handlers";
import { isCustomVehiclesEnabled, isLiveEnabled, livePasscode } from "@/lib/config";
import { findPreset, hasVehicle, loadSiblings, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { getLlm, isBudgetExhausted } from "@/lib/llm";
import { liveConcurrency, liveRunLimiter } from "@/lib/ratelimit";

export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  return handleInvestigate(request, {
    isLiveEnabled,
    isCustomVehiclesEnabled,
    isBudgetExhausted,
    getLlm,
    findPreset,
    loadVehicle,
    hasVehicle,
    siblings: loadSiblings,
    snapshotDate,
    limiter: liveRunLimiter,
    concurrency: liveConcurrency,
    livePasscode,
  });
}
