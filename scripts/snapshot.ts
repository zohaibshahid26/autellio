// Build redacted NHTSA snapshots (ARCHITECTURE §6, DATA_AND_SAFETY §6). Local only.
//
//   npm run snapshot                 # every vehicle in data/snapshot-targets.json
//   npm run snapshot -- --only FORD_ESCAPE_2022
//
// Raw API responses live only in memory: they go straight through the same
// ingest + redaction pipeline the app uses, and only the redacted result is
// written. Node fetch times out on some machines, so each request falls back
// to curl (execFile with an argument array, never a shell string).
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { buildSnapshot } from "../src/lib/ingest";
import { redact, totalHits } from "../src/lib/ingest/redact";
import {
  complaintsUrl,
  recallsUrl,
  vehicleKey,
  type RawComplaintsResponse,
  type RawRecallsResponse,
  type VehicleRef,
} from "../src/lib/nhtsa/types";
import { SNAPSHOT_DIR, familyVehicles, loadFamilies } from "./lib/families";

const execFileAsync = promisify(execFile);
const USER_AGENT = "autellio-snapshot/1.0 (public NHTSA data, research demo)";
const FETCH_TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 3; // 1 fetch + up to 2 curl tries
const POLITE_DELAY_MS = 400;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string): Promise<{ data: T; via: string }> {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { data: (await res.json()) as T, via: "fetch" };
  } catch {
    // fall through to curl
  }
  let lastError: unknown;
  for (let attempt = 2; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        ["-g", "-s", "--fail", "--max-time", "30", "-A", USER_AGENT, "-H", "Accept: application/json", url],
        { maxBuffer: 64 * 1024 * 1024 },
      );
      return { data: JSON.parse(stdout) as T, via: "curl" };
    } catch (e) {
      lastError = e;
      await sleep(attempt * 750);
    }
  }
  throw new Error(`fetch and curl both failed for ${url}: ${(lastError as Error)?.message ?? lastError}`);
}

/** Re-scan the written snapshot's free text with the redaction detectors. */
function residualHits(snapshot: ReturnType<typeof buildSnapshot>): number {
  const stop = [snapshot.vehicle.make, snapshot.vehicle.model];
  let n = 0;
  for (const c of snapshot.complaints) n += totalHits(redact(c.narrative, { extraStopWords: stop }).hits);
  for (const r of snapshot.recalls)
    for (const t of [r.summary, r.consequence, r.remedy]) n += totalHits(redact(t, { extraStopWords: stop }).hits);
  return n;
}

async function snapshotVehicle(v: VehicleRef): Promise<void> {
  const key = vehicleKey(v);
  const complaints = await getJson<RawComplaintsResponse>(complaintsUrl(v));
  await sleep(POLITE_DELAY_MS);
  const recalls = await getJson<RawRecallsResponse>(recallsUrl(v));
  const snap = buildSnapshot(v, complaints.data, recalls.data, new Date().toISOString());
  const residual = residualHits(snap);
  if (residual > 0) throw new Error(`${key}: ${residual} PII detector hit(s) remain after redaction; not written`);
  writeFileSync(join(SNAPSHOT_DIR, `${key}.json`), JSON.stringify(snap, null, 1) + "\n");
  console.log(
    `${key.padEnd(28)} complaints ${String(snap.complaints.length).padStart(5)} (excl ${snap.metrics.excludedComplaints})` +
      `  recalls ${String(snap.recalls.length).padStart(3)}  unmapped ${snap.metrics.unmappedLabels}` +
      `  unparsedDates ${snap.metrics.unparsedDates}  redactions ${totalHits(snap.redaction.hits)}  via ${complaints.via}/${recalls.via}`,
  );
  if (snap.metrics.unmappedLabels > 0) console.log(`  unmapped labels: ${snap.metrics.unmappedLabelList.join(" | ")}`);
}

async function main() {
  mkdirSync(SNAPSHOT_DIR, { recursive: true });
  const onlyIdx = process.argv.indexOf("--only");
  const only = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : null;
  const seen = new Set<string>();
  const vehicles = loadFamilies()
    .flatMap(familyVehicles)
    .filter((v) => {
      const k = vehicleKey(v);
      if (seen.has(k) || (only && k !== only)) return false;
      seen.add(k);
      return true;
    });
  let failed = 0;
  for (const v of vehicles) {
    try {
      await snapshotVehicle(v);
    } catch (e) {
      failed++;
      console.error(`FAILED ${vehicleKey(v)}: ${(e as Error).message}`);
    }
    await sleep(POLITE_DELAY_MS);
  }
  console.log(`\n${vehicles.length - failed}/${vehicles.length} snapshots written to data/snapshots/`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
