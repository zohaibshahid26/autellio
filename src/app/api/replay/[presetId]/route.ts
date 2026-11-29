// GET /api/replay/{presetId}?speed=1|2|4 — a recorded investigation streamed as
// SSE. $0: no LLM and no NHTSA calls; works with the kill switch off and with no
// LiteLLM configuration at all (DATA_AND_SAFETY §6).
import { connection } from "next/server";
import { handleReplay } from "@/lib/api/handlers";
import { replayLimiter } from "@/lib/ratelimit";
import { loadReplay } from "@/lib/replay/store";

export const maxDuration = 90;

export async function GET(request: Request, { params }: { params: Promise<{ presetId: string }> }): Promise<Response> {
  await connection(); // request-time only (Cache Components would otherwise try to prerender)
  const { presetId } = await params;
  return handleReplay(request, presetId, { loadReplay, limiter: replayLimiter });
}
