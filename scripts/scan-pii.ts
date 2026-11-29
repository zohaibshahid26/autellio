// PII scan over committed data (DATA_AND_SAFETY §5 residual-risk controls).
// Runs the same detectors as src/lib/ingest/redact.ts over every free-text field
// in data/**/*.json. Exits 1 on any hit. Prints locations and kinds, never text.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { redact, type RedactionHits } from "../src/lib/ingest/redact";
import { ROOT } from "./lib/families";

/** Keys whose values are free text that could contain PII. Codes and IDs are excluded. */
const FREE_TEXT_KEYS = new Set([
  "narrative",
  "summary",
  "consequence",
  "remedy",
  "text",
  "quote",
  "rationale",
  "why",
  "message",
  "reason",
  "buyerSummary",
]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".json") ? [p] : [];
  });
}

interface Finding {
  file: string;
  path: string;
  kinds: string[];
}

function scanValue(value: unknown, path: string, stop: string[], out: Omit<Finding, "file">[]) {
  if (Array.isArray(value)) value.forEach((v, i) => scanValue(v, `${path}[${i}]`, stop, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "string" && FREE_TEXT_KEYS.has(k)) {
        // Public NHTSA complaint numbers (ODI) from our own snapshots are evidence
        // references, not personal IDs; mask them first (same rule as gate G5).
        const masked = v.replace(/\b\d{6,9}\b/g, (m) => (KNOWN_ODIS.has(m) ? "ODI" : m));
        const hits: RedactionHits = redact(masked, { extraStopWords: stop }).hits;
        const kinds = Object.entries(hits)
          .filter(([, n]) => n > 0)
          .map(([kind, n]) => `${kind}×${n}`);
        if (kinds.length) out.push({ path: `${path}.${k}`, kinds });
      } else scanValue(v, `${path}.${k}`, stop, out);
    }
  }
}

const dataDir = join(ROOT, "data");
const files = walk(dataDir);

/** Every ODI number in the committed snapshots. Unknown 6–9 digit numbers still count as IDs. */
const KNOWN_ODIS = new Set<string>();
for (const file of files.filter((p) => /[\\/]snapshots[\\/]/.test(p))) {
  for (const c of JSON.parse(readFileSync(file, "utf8")).complaints ?? []) KNOWN_ODIS.add(String(c.odi));
}
const findings: Finding[] = [];
for (const file of files) {
  const json = JSON.parse(readFileSync(file, "utf8"));
  const stop = json?.vehicle ? [json.vehicle.make, json.vehicle.model] : [];
  const local: Omit<Finding, "file">[] = [];
  scanValue(json, "$", stop, local);
  findings.push(...local.map((f) => ({ file: relative(ROOT, file), ...f })));
}

if (findings.length > 0) {
  console.error(`scan-pii: ${findings.length} finding(s)`);
  for (const f of findings.slice(0, 50)) console.error(`  ${f.file} ${f.path}: ${f.kinds.join(", ")}`);
  process.exit(1);
}
console.log(`scan-pii: 0 findings (${files.length} JSON files under data/)`);
