// Preset screening (PLAN.md P1 gate): runs the deterministic checks over each
// family's snapshots and prints a markdown table. No LLM calls, no network.
//   npm run screen
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkPostRemedy } from "../src/lib/defectMath/postRemedy";
import { checkScope } from "../src/lib/defectMath/scope";
import { checkSignalShape } from "../src/lib/defectMath/signalShape";
import { complaintsInGroup, groupOverview, incidentCounts, recallsInGroup } from "../src/lib/defectMath/incidents";
import { vehicleLabel, type VehicleData } from "../src/lib/defectMath/types";
import { ceilingVerdict } from "../src/lib/defectMath/verdict";
import { COMPONENT_GROUP_NAMES, isComponentGroup, type ComponentGroup } from "../src/lib/ingest/components";
import type { Snapshot } from "../src/lib/ingest/types";
import { vehicleKey, type VehicleRef } from "../src/lib/nhtsa/types";
import { SNAPSHOT_DIR, loadFamilies } from "./lib/families";

function load(v: VehicleRef): VehicleData | null {
  const p = join(SNAPSHOT_DIR, `${vehicleKey(v)}.json`);
  if (!existsSync(p)) return null;
  const s = JSON.parse(readFileSync(p, "utf8")) as Snapshot;
  return { vehicle: s.vehicle, complaints: s.complaints, recalls: s.recalls };
}

const mark = (flagged: boolean) => (flagged ? "▲" : "○");
const rows: string[] = [];
const notes: string[] = [];

for (const f of loadFamilies()) {
  const base = load(f.base);
  if (!base) {
    notes.push(`${f.id}: base snapshot missing`);
    continue;
  }
  const others = [
    ...f.adjacentYears.map((modelYear) => load({ ...f.base, modelYear })),
    ...f.siblings.map(load),
  ].filter((d): d is VehicleData => d !== null);

  const focus: ComponentGroup[] =
    f.focus.length > 0
      ? f.focus.filter(isComponentGroup)
      : groupOverview(base)
          .filter((r) => r.group !== "OTHER")
          .slice(0, 3)
          .map((r) => r.group);

  for (const group of focus) {
    const inGroup = complaintsInGroup(base.complaints, group);
    const inc = incidentCounts(inGroup);
    const a = checkScope(base, others, group);
    const b = checkPostRemedy(base, group, null);
    const c = checkSignalShape(base, group);
    const verdict = ceilingVerdict({ checks: [a, b, c], groupComplaints: inGroup.length });
    const examined = (a.detail.rows as { vehicle: string; covered: boolean; complaints: number }[])
      .map((r) => `${r.vehicle.replace(/^\d{4} /, (y) => y)}: ${r.complaints}${r.covered ? "" : " (no recall)"}`)
      .join("; ");
    rows.push(
      `| ${vehicleLabel(base.vehicle)}${f.control ? " (control)" : ""} | ${COMPONENT_GROUP_NAMES[group]} | ${inGroup.length} | ${recallsInGroup(base.recalls, group).length} | ` +
        `${inc.crash}/${inc.fire}/${inc.injuries} | ${mark(a.flagged)} ${a.label} | ` +
        `${mark(b.flagged)} ${b.label}${b.numbers.filedAfterRemedy !== undefined ? `: ${b.numbers.filedAfterRemedy} after (${b.numbers.afterRemedyMentioningRepair} mention a recall repair)` : ""} | ` +
        `${mark(c.flagged)} ${c.label} (${c.numbers.activeMonths ?? 0} mo) | ${verdict.ceiling} |`,
    );
    notes.push(`${vehicleLabel(base.vehicle)} / ${group}: examined ${examined}`);
  }

  // Sibling evidence: does any base recall summary name the sibling model?
  for (const s of f.siblings) {
    const named = base.recalls.filter((r) => r.summary.toUpperCase().includes(s.model)).map((r) => r.campaign);
    notes.push(
      `${f.id} sibling ${vehicleLabel(s)}: ${named.length ? `named in base recall summaries ${named.join(", ")}` : "NOT named in base recall summaries"}${load(s) ? "" : " (snapshot missing)"}`,
    );
  }
}

console.log("| Candidate | Focus group | Complaints (group) | Recalls (group) | Crash/fire/injuries | A: recall coverage | B: after the fix | C: signal shape | Code ceiling |");
console.log("|---|---|---|---|---|---|---|---|---|");
for (const r of rows) console.log(r);
console.log("\nNotes:");
for (const n of notes) console.log(`- ${n}`);
