// GET /api/evidence/{presetId}?odi=…|campaign=… — one redacted complaint excerpt
// or one recall from the preset's own snapshots, for the excerpt drawer. $0.
import { connection } from "next/server";
import { handleEvidence } from "@/lib/api/handlers";
import { familyVehicles, findPreset, loadVehicle } from "@/lib/data/snapshots";
import { TEXT_LIMITS, truncate } from "@/lib/ingest/redact";
import { replayLimiter } from "@/lib/ratelimit";

export async function GET(request: Request, { params }: { params: Promise<{ presetId: string }> }): Promise<Response> {
  await connection();
  const { presetId } = await params;
  return handleEvidence(request, presetId, {
    findPreset,
    familyVehicles,
    loadVehicle,
    limiter: replayLimiter,
    excerpt: (t) => truncate(t, TEXT_LIMITS.DISPLAY),
  });
}
