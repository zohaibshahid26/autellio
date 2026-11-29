// POST /api/investigate — one live, capped investigation streamed as SSE.
// Guarded by input validation, the kill switch, the budget auto-disable, per-instance concurrency and the
// per-run caps (ARCHITECTURE §3, §8). Open to every visitor: no passcode, no per-visitor quota.
// Bundled cars read their snapshots; any other car is fetched from NHTSA first (custom-vehicles flag).
import { handleInvestigate } from "@/lib/api/handlers";
import { isCustomVehiclesEnabled, isLiveEnabled } from "@/lib/config";
import { findPreset, hasVehicle, loadSiblings, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { getLlm, isBudgetExhausted } from "@/lib/llm";
import { liveNhtsa } from "@/lib/nhtsa/live";
import { liveConcurrency } from "@/lib/ratelimit";

export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  return handleInvestigate(request, {
    isLiveEnabled,
    isCustomVehiclesEnabled,
    isBudgetExhausted,
    getLlm,
    findPreset,
    loadVehicle: (v) => loadVehicle(v) ?? liveNhtsa.peek(v)?.data ?? null,
    hasVehicle: (v) => hasVehicle(v) || liveNhtsa.peek(v) !== null,
    siblings: loadSiblings,
    snapshotDate: (v) => (hasVehicle(v) ? snapshotDate(v) : (liveNhtsa.peek(v)?.fetchedAt ?? new Date().toISOString().slice(0, 10))),
    concurrency: liveConcurrency,
    prepareVehicle: async (v) => (await liveNhtsa.family(v)) !== null,
  });
}
