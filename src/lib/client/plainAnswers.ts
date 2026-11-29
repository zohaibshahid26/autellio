/**
 * Plain-language answers for end users (DESIGN §6.17). Each of the three checks becomes a question with a
 * short answer and one sentence. Every number comes from the code-computed check result; no model text.
 * Pure and deterministic, so it is unit-tested against the recorded case files.
 */
import type { CaseFile, CheckResult, Objection } from "../events/types";
import { COMPONENT_GROUP_NAMES } from "../ingest/components";

export type AnswerTone = "concern" | "ok" | "unknown";

export interface PlainAnswer {
  check: "A" | "B" | "C";
  question: string;
  answer: string;
  tone: AnswerTone;
  sentence: string;
}

const same = (a: CaseFile["vehicle"], b: CaseFile["vehicle"]) => a.make === b.make && a.model === b.model && a.modelYear === b.modelYear;
/** The fields the plain answers read: works for recorded case-file checks and fresh code-only checks alike. */
export type CheckLike = Pick<CheckResult, "label" | "flagged" | "numbers">;
const n = (c: CheckLike, k: string) => c.numbers[k] ?? 0;
const plural = (x: number, one: string, many = `${one}s`) => `${x.toLocaleString("en-US")} ${x === 1 ? one : many}`;

export const QUESTIONS = {
  A: "Does a recall cover the problem?",
  B: "Did the recall fix work?",
  C: "Is it a lasting problem or a short burst?",
} as const;

function answerA(c: CheckLike, part: string): PlainAnswer {
  const base = { check: "A" as const, question: QUESTIONS.A };
  const examined = n(c, "vehiclesExamined");
  if (c.label.startsWith("Uncovered: ")) {
    return { ...base, tone: "concern", answer: "Not everywhere", sentence: `${c.label.slice(11)} has ${plural(n(c, "largestGapComplaints"), "complaint")} about the ${part}, but no recall, while a related vehicle has one.` };
  }
  if (c.label === "Base vehicle outside recall coverage") {
    return { ...base, tone: "concern", answer: "Not for this car", sentence: `This car has ${plural(n(c, "largestGapComplaints"), "complaint")} about the ${part} and no recall for it, while a related vehicle has one.` };
  }
  if (c.label === "No recall covers this component") {
    return { ...base, tone: "concern", answer: "No", sentence: `None of the ${plural(examined, "vehicle")} we checked has a recall for the ${part}, yet owners filed ${plural(n(c, "largestGapComplaints"), "complaint")} about it.` };
  }
  if (c.label === "No recall for this component in examined vehicles") {
    return { ...base, tone: "unknown", answer: "No recall", sentence: `None of the ${plural(examined, "vehicle")} we checked has a recall for the ${part}, and there are too few complaints to flag.` };
  }
  if (c.label === "Only the base vehicle examined") {
    return { ...base, tone: "unknown", answer: "Can't compare", sentence: "Only this car was checked, so there was nothing to compare it with." };
  }
  return { ...base, tone: "ok", answer: "Yes", sentence: `${n(c, "vehiclesCovered")} of the ${plural(examined, "vehicle")} we checked have a recall for the ${part}, and no uncovered vehicle stands out.` };
}

function answerB(c: CheckLike, part: string): PlainAnswer {
  const base = { check: "B" as const, question: QUESTIONS.B };
  if (n(c, "recallsInGroup") === 0) {
    return { ...base, tone: "unknown", answer: "No fix to check", sentence: `There is no recall for the ${part}, so there is no fix to test.` };
  }
  const after = n(c, "filedAfterRemedy");
  const mention = n(c, "afterRemedyMentioningRepair");
  const recurred = n(c, "verifiedRecurrenceQuotes");
  if (c.flagged) {
    return {
      ...base,
      tone: "concern",
      answer: "Complaints continue",
      sentence:
        `After the fix became available, owners filed ${plural(after, "complaint")}; ${mention.toLocaleString("en-US")} of them mention a recall repair.` +
        (recurred > 0 ? ` In ${plural(recurred, "complaint")}, the owner says the problem came back after the repair.` : ""),
    };
  }
  return { ...base, tone: "ok", answer: "No sign of trouble", sentence: `Few complaints after the fix mention a recall repair (${plural(mention, "complaint")} out of ${after.toLocaleString("en-US")}).` };
}

function answerC(c: CheckLike): PlainAnswer {
  const base = { check: "C" as const, question: QUESTIONS.C };
  const months = n(c, "activeMonths");
  const total = n(c, "complaintsWithDate");
  switch (c.label) {
    case "Sustained":
      return { ...base, tone: "concern", answer: "Lasting", sentence: `Complaints arrived in ${plural(months, "different month")}, so this isn't a one-off burst.` };
    case "Sustained, below the minimum count":
      return { ...base, tone: "unknown", answer: "Too few to tell", sentence: `Only ${plural(total, "dated complaint")}, spread over ${plural(months, "month")}. That's too few to call a pattern.` };
    case "Spike (recall-aligned)":
      return { ...base, tone: "ok", answer: "Short burst", sentence: "Most complaints came in one six-week burst right after a recall announcement, which often drives reporting." };
    case "Spike":
      return { ...base, tone: "ok", answer: "Short burst", sentence: "Most complaints came in one six-week burst rather than building up over time." };
    case "No data":
      return { ...base, tone: "unknown", answer: "No data", sentence: "There are no dated complaints about this part to look at." };
    default:
      return { ...base, tone: "unknown", answer: "No clear pattern", sentence: `Complaints are spread over ${plural(months, "month")} without a clear build-up or burst.` };
  }
}

/** Plain answers from three check results for one part (lower-case part name, e.g. "fuel system"). */
export function answersFor(checks: { A?: CheckLike; B?: CheckLike; C?: CheckLike }, part: string): PlainAnswer[] {
  const out: PlainAnswer[] = [];
  if (checks.A) out.push(answerA(checks.A, part));
  if (checks.B) out.push(answerB(checks.B, part));
  if (checks.C) out.push(answerC(checks.C));
  return out;
}

export function plainAnswers(cf: CaseFile): PlainAnswer[] {
  const part = COMPONENT_GROUP_NAMES[cf.focusComponent].toLowerCase();
  const final = (id: "A" | "B" | "C") => [...cf.checks].reverse().find((c) => c.check === id && same(c.vehicle, cf.vehicle));
  const out: PlainAnswer[] = [];
  const a = final("A");
  const b = final("B");
  const c = final("C");
  if (a) out.push(answerA(a, part));
  if (b) out.push(answerB(b, part));
  if (c) out.push(answerC(c));
  return out;
}

/** Severity in everyday words (the Skeptic's high / medium / low). */
export const DOUBT: Record<Objection["severity"], { word: string; glyph: string }> = {
  high: { word: "Serious doubt", glyph: "▲" },
  medium: { word: "Moderate doubt", glyph: "◆" },
  low: { word: "Minor caveat", glyph: "○" },
};

/** One plain sentence per kind of doubt, so readers don't need the agent's technical wording. */
export const DOUBT_KIND: Record<string, string> = {
  missing_denominator: "Counts aren't rates: we don't know how many of these cars are on the road.",
  reporting_spike: "News or a recall announcement may have prompted many of the complaints.",
  small_sample: "There are few complaints, so the pattern could be chance.",
  symptom_vs_cause: "Complaints describe what owners noticed, not a proven cause.",
  unsupported_claim: "A finding goes further than its sources support.",
  scope_ambiguity: "It isn't certain the same part and problem apply to every vehicle compared.",
  remedy_date_proxy: "The date the fix became available is an estimate, so the before-and-after split may be off.",
};

/** Short definitions for the few terms an end user can't avoid. */
export const GLOSSARY = {
  NHTSA: "The U.S. National Highway Traffic Safety Administration. It publishes owner complaints and manufacturer recalls.",
  complaint: "A report an owner filed with NHTSA. Complaints are not checked by NHTSA, so they are signals, not proof.",
  recall: "A manufacturer's notice that a part needs a free repair for safety reasons.",
  fix: "The repair a recall offers. We estimate it became available 60 days after the recall was reported.",
  "second opinion": "A separate AI agent that reviews the findings, looks for weak spots, and can only lower the verdict.",
} as const;
export type GlossaryTerm = keyof typeof GLOSSARY;

/** Complaints per part for the base vehicle, from the code-computed overview counts in the ledger. */
export function complaintsByPart(cf: CaseFile): { name: string; count: number; focus: boolean }[] {
  const names = new Set<string>(Object.values(COMPONENT_GROUP_NAMES));
  const focusName = COMPONENT_GROUP_NAMES[cf.focusComponent];
  const out: { name: string; count: number; focus: boolean }[] = [];
  for (const e of cf.ledger) {
    if (!e.producedBy.startsWith("defectMath.incidents") || typeof e.value !== "number") continue;
    const m = /^(.+) complaints, (.+)$/.exec(e.label);
    if (!m || !names.has(m[1]) || out.some((x) => x.name === m[1])) continue;
    if (e.value > 0) out.push({ name: m[1], count: e.value, focus: m[1] === focusName });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The focus part on every vehicle examined, with recall coverage, from the recall-coverage check. Base vehicle first. */
export function relatedCars(cf: CaseFile): { vehicle: string; complaints: number; covered: boolean; base: boolean }[] {
  const a = [...cf.checks].reverse().find((c) => c.check === "A" && same(c.vehicle, cf.vehicle));
  const rows = (a?.detail?.rows as { vehicle: string; complaints: number; covered: boolean }[] | undefined) ?? [];
  return rows.map((r, i) => ({ vehicle: r.vehicle, complaints: r.complaints, covered: r.covered, base: i === 0 }));
}
