// GET /api/health — live-mode status, presets, data date, and deployed version.
// No secrets. Runs at request time so the kill switch is never baked in at build.
import { connection } from "next/server";
import { handleHealth } from "@/lib/api/handlers";
import { isLiveEnabled, livePasscode } from "@/lib/config";
import { loadPresets, snapshotDate } from "@/lib/data/snapshots";
import { isBudgetExhausted } from "@/lib/llm";
import { hasValidReplay } from "@/lib/replay/store";

export async function GET(): Promise<Response> {
  await connection();
  return handleHealth({
    isLiveEnabled,
    isBudgetExhausted,
    livePasscodeRequired: () => livePasscode() !== null,
    presets: loadPresets,
    hasValidReplay,
    snapshotDate,
    version: () => process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
  });
}
