// Run one real investigation and record it (ARCHITECTURE §9, DATA_AND_SAFETY §6).
// This spends real LiteLLM budget, so it refuses to run without --confirm-spend.
//
//   npm run record -- --preset ford-escape-2022-fuel --dry --confirm-spend
//       --dry: write to the OS temp dir (PLAN check 3.8), not data/replays/
//
// Guards: every orchestrator cap applies; the run is aborted if the reported
// cost passes MAX_RECORD_COST_USD; each call logs model, tokens, latency, cost.
import { setMaxListeners } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MODELS, PROMPT_VERSION } from "../src/lib/config";
import { findPreset, hasVehicle, loadSiblings, loadVehicle, snapshotDate } from "../src/lib/data/snapshots";
import type { AutellioEvent } from "../src/lib/events/types";
import { LiteLlmClient, RpmLimiter, type TelemetryLine } from "../src/lib/llm-core";
import { runInvestigation } from "../src/lib/orchestrator/run";

const MAX_RECORD_COST_USD = 1.0;

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}
const flag = (name: string) => process.argv.includes(name);

async function main() {
  const presetId = arg("--preset");
  const preset = presetId ? findPreset(presetId) : null;
  if (!preset) {
    console.error(`Unknown or missing --preset. Use one of the ids in data/presets.json.`);
    process.exit(2);
  }
  if (!flag("--confirm-spend")) {
    console.error("This run spends real LiteLLM budget. Re-run with --confirm-spend once the owner has approved it.");
    process.exit(2);
  }
  process.loadEnvFile(".env.local");

  const telemetry: TelemetryLine[] = [];
  const events: AutellioEvent[] = [];
  const ac = new AbortController();
  // One signal is shared by every LLM call in the run (up to 12), each adding a listener.
  setMaxListeners(50, ac.signal);
  let reportedCost = 0;

  const llm = new LiteLlmClient({
    baseURL: process.env.LITELLM_BASE_URL ?? "",
    apiKey: process.env.LITELLM_API_KEY ?? "",
    isLiveEnabled: () => true,
    enforceKillSwitch: false, // owner-approved recording; the orchestrator's caps still apply
    limiter: new RpmLimiter(30, 10_000),
    log: (l) => {
      telemetry.push(l);
      reportedCost += l.costUsd ?? 0;
      console.log(`  [llm] ${l.step.padEnd(22)} ${l.model.padEnd(18)} ${l.ok ? "ok  " : "FAIL"} ${String(l.tokensIn).padStart(6)} in ${String(l.tokensOut).padStart(5)} out  ${l.costUsd !== null ? `$${l.costUsd.toFixed(5)}` : "cost n/a"}  ${l.ms} ms${l.error ? `  ${l.error}` : ""}`);
      if (reportedCost > MAX_RECORD_COST_USD) {
        console.error(`  Cost guard: reported cost $${reportedCost.toFixed(4)} passed $${MAX_RECORD_COST_USD}; aborting.`);
        ac.abort();
      }
    },
  });

  const started = Date.now();
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  console.log(`Recording ${preset.id} (${preset.vehicle.modelYear} ${preset.vehicle.make} ${preset.vehicle.model}, ${preset.focusComponent})${flag("--dry") ? " [dry]" : ""}`);
  const caseFile = await runInvestigation(
    { vehicle: preset.vehicle, focusComponent: preset.focusComponent },
    {
      llm,
      loadVehicle,
      hasVehicle,
      siblings: loadSiblings(),
      isLiveEnabled: () => true,
      emit: (e) => events.push(e),
      dataSnapshotDate: snapshotDate(preset.vehicle),
      caseIdPrefix: preset.id,
      stamp,
      runId: `rec-${stamp}`,
      clock: () => Date.now(),
      signal: ac.signal,
      replayUrl: `/case/${preset.id}?mode=replay`,
    },
  );

  const replay = {
    schemaVersion: 1,
    presetId: preset.id,
    recordedAt: new Date().toISOString(),
    promptVersion: PROMPT_VERSION,
    models: MODELS,
    caps: events.find((e) => e.type === "run.started")?.payload && (events.find((e) => e.type === "run.started") as Extract<AutellioEvent, { type: "run.started" }>).payload.caps,
    dataSnapshotDate: snapshotDate(preset.vehicle),
    recordedCostUsd: Math.round(reportedCost * 100_000) / 100_000,
    events,
    caseFile,
  };
  const dir = flag("--dry") ? join(tmpdir(), "autellio-dry") : join(process.cwd(), "data", "replays");
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${preset.id}.json`);
  writeFileSync(out, JSON.stringify(replay, null, 1) + "\n");

  const tokensIn = telemetry.reduce((n, t) => n + t.tokensIn, 0);
  const tokensOut = telemetry.reduce((n, t) => n + t.tokensOut, 0);
  console.log(`\nResult: ${caseFile ? caseFile.verdict.level : "no case file (" + (events.at(-1)?.type ?? "?") + ")"}`);
  console.log(`Calls: ${telemetry.length} (${telemetry.filter((t) => !t.ok).length} failed) · tokens ${tokensIn} in / ${tokensOut} out · reported cost $${reportedCost.toFixed(4)} · ${(Date.now() - started) / 1000}s`);
  if (caseFile) {
    console.log(`Caps used: ${Object.entries(caseFile.caps).map(([k, v]) => `${k} ${v.used}/${v.limit}`).join(", ")}`);
    console.log(`Claims kept ${caseFile.brief.claims.length}, dropped ${caseFile.brief.droppedClaims.length}; objections ${caseFile.skeptic.objections.length}; revised ${caseFile.brief.revised}`);
  }
  console.log(`Wrote ${out}`);
}

main().catch((e) => {
  console.error(`record failed: ${(e as Error).name}: ${(e as Error).message}`);
  process.exit(1);
});
