/**
 * Deterministic gates G1–G5 (AGENTS §6). Pure functions: each returns
 * { pass, reason } and never calls a model. G6 lives in ./schemas.
 */
import type { Claim, LedgerEntry } from "../events/types";
import { containsRedactionToken, redact, totalHits } from "../ingest/redact";
import type { Ledger } from "../ledger/ledger";

export interface GateOutcome {
  pass: boolean;
  reason?: string;
}
const PASS: GateOutcome = { pass: true };
const fail = (reason: string): GateOutcome => ({ pass: false, reason });

// ---------------------------------------------------------------------------
// G1_REFS: every ref exists; a claim tied to a check cites ≥ 1 entry from that check.
// ---------------------------------------------------------------------------
export function gateRefs(claim: Pick<Claim, "ledgerRefs" | "check">, ledger: Ledger): GateOutcome {
  if (claim.ledgerRefs.length === 0) return fail("no ledger references");
  const missing = claim.ledgerRefs.filter((id) => !ledger.has(id));
  if (missing.length > 0) return fail(`unknown ledger ids: ${missing.join(", ")}`);
  if (claim.check && !claim.ledgerRefs.some((id) => ledger.get(id)?.check === claim.check)) {
    return fail(`claims check ${claim.check} but cites no entry produced by that check`);
  }
  return PASS;
}

// ---------------------------------------------------------------------------
// G2_NUMBERS: every number in prose is a value (or label number) of a cited
// ledger entry, a model year of an examined vehicle, or an ID in cited sources.
// ---------------------------------------------------------------------------
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const LEDGER_ID = /\bE-\d{3}\b/g;
const SMALL_CHECK_COUNT = /\b[1-3](?=\s+checks?\b)/gi;
// Standalone numbers only: "1.5L", "V6", "4WD", "22V859000" are not numbers here.
const NUMBER = /(?<![A-Za-z\d.])\d[\d,]*(?:\.\d+)?(?![A-Za-z\d]|\.\d)/g;

export function gateNumbers(text: string, cited: readonly LedgerEntry[], modelYears: readonly number[]): GateOutcome {
  if (text.includes("%")) return fail("percent sign (no rates allowed)");
  const nums = new Set<number>(modelYears);
  const dates = new Set<string>();
  const ids = new Set<string>();
  for (const e of cited) {
    if (typeof e.value === "number") nums.add(e.value);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(e.value)) dates.add(e.value);
    for (const m of e.label.matchAll(NUMBER)) nums.add(Number(m[0].replace(/,/g, "")));
    for (const s of e.sources) ids.add(s.id);
  }
  const bad: string[] = [];
  let rest = text.replace(ISO_DATE, (d) => {
    if (!dates.has(d)) bad.push(d);
    return " ";
  });
  rest = rest.replace(LEDGER_ID, " ").replace(SMALL_CHECK_COUNT, " ");
  for (const m of rest.matchAll(NUMBER)) {
    const token = m[0].replace(/,/g, "");
    if (ids.has(token)) continue;
    if (!nums.has(Number(token))) bad.push(m[0]);
  }
  return bad.length ? fail(`numbers not in cited evidence: ${[...new Set(bad)].join(", ")}`) : PASS;
}

// ---------------------------------------------------------------------------
// G3_QUOTE: a Reader quote is a literal substring of that ODI's redacted narrative.
// ---------------------------------------------------------------------------
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function gateQuote(
  tag: { odi: string; quote: string },
  narrativeByOdi: ReadonlyMap<string, string>,
): GateOutcome {
  const narrative = narrativeByOdi.get(tag.odi);
  if (narrative === undefined) return fail("ODI not in this batch");
  const q = norm(tag.quote);
  if (q.length < 12 || q.length > 200) return fail("quote must be 12–200 characters");
  if (containsRedactionToken(tag.quote)) return fail("quote contains a redaction token");
  if (!norm(narrative).includes(q)) return fail("quote is not an exact substring of the complaint");
  return PASS;
}

// ---------------------------------------------------------------------------
// G4_WORDING (DATA_AND_SAFETY §7). Objections are caveats about evidence, so
// the causal, root-cause, and rate rows don't apply to them.
// ---------------------------------------------------------------------------
interface WordingRule {
  id: string;
  re: RegExp;
  appliesToObjections: boolean;
}
export const WORDING_RULES: readonly WordingRule[] = [
  { id: "defect_confirmed", re: /\bdefects?\s+(?:is\s+|are\s+)?(?:confirmed|proven|established)\b|\bconfirmed\s+defects?\b/i, appliesToObjections: true },
  { id: "defective", re: /\bdefective\b/i, appliesToObjections: true },
  { id: "causal", re: /\b(?:caus(?:e|es|ed|ing)|due to|because of|results? (?:in|from)|resulted (?:in|from)|leads? to|led to)\b/i, appliesToObjections: false },
  { id: "root_cause", re: /\broot cause\b/i, appliesToObjections: false },
  { id: "rates", re: /%|\bpercent\b|\brates?\b|\bper (?:vehicle|car|1,?000)\b|\bincidence\b|\bfrequency\b/i, appliesToObjections: false },
  { id: "alarmist", re: /\b(?:dangerous|unsafe|deadly|death ?trap)\b/i, appliesToObjections: true },
  { id: "purchase_advice", re: /\b(?:lemon|avoid this car|do not buy|don't buy)\b/i, appliesToObjections: true },
  { id: "overclaim", re: /\b(?:guarantee[sd]?|certainly|definitely|proves?)\b/i, appliesToObjections: true },
  { id: "recall_failed", re: /\b(?:the )?recall (?:failed|didn't work|did not work)\b/i, appliesToObjections: true },
  { id: "false_attribution", re: /\bNHTSA (?:says|confirms|found)\b/i, appliesToObjections: true },
];

export function gateWording(text: string, variant: "claim" | "note" | "objection"): GateOutcome {
  for (const rule of WORDING_RULES) {
    if (variant === "objection" && !rule.appliesToObjections) continue;
    if (rule.re.test(text)) return fail(`banned wording (${rule.id})`);
  }
  return PASS;
}

// ---------------------------------------------------------------------------
// G5_PII: the redaction detectors find nothing. Known public IDs (ODI and
// campaign numbers from the ledger) are masked first so they don't read as IDs.
// ---------------------------------------------------------------------------
export function gatePii(text: string, allowedIds: ReadonlySet<string>, stopWords: readonly string[] = []): GateOutcome {
  const masked = text.replace(/\b\d{6,9}\b/g, (m) => (allowedIds.has(m) ? "ODI" : m));
  const hits = redact(masked, { extraStopWords: stopWords }).hits;
  if (totalHits(hits) === 0) return PASS;
  const kinds = Object.entries(hits)
    .filter(([, n]) => n > 0)
    .map(([k]) => k);
  return fail(`personal data detected (${kinds.join(", ")})`);
}

export { SubmitBrief, SubmitPivots, SubmitPlan, SubmitRecheck, SubmitReview, SubmitTags, validateArgs } from "./schemas";
