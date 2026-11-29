/**
 * Folds the event stream into what the case workspace shows (DESIGN §6).
 * Pure and deterministic: the same events always give the same view.
 */
import type { AutellioEvent, CaseFile, CheckResult, Objection, StateId, Verdict } from "../events/types";
import { COMPONENT_GROUP_NAMES, isComponentGroup } from "../ingest/components";
import { DOUBT, DOUBT_KIND, QUESTIONS } from "./plainAnswers";
import { vehicleLabel } from "../defectMath/types";
import type { VehicleRef } from "../nhtsa/types";

export type StepStatus = "pending" | "running" | "done" | "skipped" | "failed";
export type ActorLabel = "Code" | "Investigator" | "Reader" | "Skeptic";

/** Routing sheet steps, S1–S15 (DESIGN §6.3). */
export const STEPS: { state: StateId; name: string; actor: ActorLabel }[] = [
  { state: "S1", name: "Check access", actor: "Code" },
  { state: "S2", name: "Load complaints and recalls", actor: "Code" },
  { state: "S3", name: "Count complaints by part", actor: "Code" },
  { state: "S4", name: "Plan the investigation", actor: "Investigator" },
  { state: "S5", name: "Read complaints", actor: "Reader" },
  { state: "S6", name: "Answer the three questions", actor: "Code" },
  { state: "S7", name: "Pick other cars to compare", actor: "Investigator" },
  { state: "S8", name: "Check the other cars", actor: "Code" },
  { state: "S9", name: "Write the findings", actor: "Investigator" },
  { state: "S10", name: "Check claims against sources", actor: "Code" },
  { state: "S11", name: "Second opinion", actor: "Skeptic" },
  { state: "S12", name: "Revise the findings", actor: "Investigator" },
  { state: "S13", name: "Second opinion recheck", actor: "Skeptic" },
  { state: "S14", name: "Set verdict", actor: "Code" },
  { state: "S15", name: "Done", actor: "Code" },
];

export const GATE_NAMES: Record<string, string> = {
  G1_REFS: "Evidence references are valid",
  G2_NUMBERS: "Numbers match evidence",
  G3_QUOTE: "Quote copied exactly",
  G4_WORDING: "Wording allowed",
  G5_PII: "No personal data",
  G6_SCHEMA: "Answer well-formed",
};

export const TOOL_NAMES: Record<string, string> = {
  nhtsa_inspect_vehicle: "Looked at a related car",
  nhtsa_read_complaints: "Read owner complaints",
  case_recheck: "Rechecked a result",
  case_get_ledger: "Looked up sources",
};

export type TraceLine =
  | { kind: "tool"; callId: string; tool: string; args: Record<string, unknown>; ok?: boolean; summary?: string; truncated?: boolean }
  | { kind: "gateFail"; gate: string; subject: string; reason?: string }
  | { kind: "plan"; focus: string; strategy: string; hypotheses: { id: string; check: string; text: string }[]; fallback: boolean }
  | { kind: "pivot"; chosen: { optionId: string; rationale: string; label: string; why: string }[]; declined: { optionId: string; label: string; why: string }[] }
  | { kind: "objection"; id: string; severity: string; text: string }
  | { kind: "revision"; claimsBefore: number; claimsAfter: number; addressed: string[] }
  | { kind: "note"; text: string };

export interface StepView {
  state: StateId;
  name: string;
  actor: ActorLabel;
  status: StepStatus;
  reason?: string;
  lines: TraceLine[];
  gatesPassed: number;
  gatesFailed: number;
}

export interface BudgetView {
  calls: number;
  tokens: number;
  costEstimateUsd: number | null;
  capsHit: string[];
}

export interface RunView {
  phase: "idle" | "running" | "done" | "error" | "stopped";
  mode: "live" | "replay" | null;
  steps: StepView[];
  current: StateId | null;
  caps: { calls: number; tokens: number } | null;
  budget: BudgetView;
  objections: Objection[];
  verdict: { level: Verdict; reasons: string[]; downgradedBy: string[] } | null;
  caseFile: CaseFile | null;
  /** Check results as they arrive (from the case file at the end). */
  checks: CheckResult[];
  /** The base vehicle, from run.started. */
  vehicle: VehicleRef | null;
  error: { code: string; message: string; replayUrl?: string } | null;
  eventCount: number;
}

export function initialRunView(): RunView {
  return {
    phase: "idle",
    mode: null,
    steps: STEPS.map((s) => ({ ...s, status: "pending", lines: [], gatesPassed: 0, gatesFailed: 0 })),
    current: null,
    caps: null,
    budget: { calls: 0, tokens: 0, costEstimateUsd: null, capsHit: [] },
    objections: [],
    verdict: null,
    caseFile: null,
    checks: [],
    vehicle: null,
    error: null,
    eventCount: 0,
  };
}

function vehicleText(v: { make: string; model: string; modelYear: number }): string {
  const cap = (w: string) => (/\d|-/.test(w) || w.length <= 3 ? w : w.charAt(0) + w.slice(1).toLowerCase());
  return `${v.modelYear} ${cap(v.make)} ${v.model.split(/\s+/).map(cap).join(" ")}`;
}

function withStep(view: RunView, state: StateId | null, fn: (s: StepView) => StepView): RunView {
  const target = state ?? view.current;
  if (!target) return view;
  return { ...view, steps: view.steps.map((s) => (s.state === target ? fn(s) : s)) };
}

const addLine = (line: TraceLine) => (s: StepView): StepView => ({ ...s, lines: [...s.lines, line] });

export function reduceRun(view: RunView, e: AutellioEvent): RunView {
  const v: RunView = { ...view, eventCount: view.eventCount + 1 };
  switch (e.type) {
    case "run.started":
      return {
        ...initialRunView(),
        phase: "running",
        mode: e.payload.mode,
        vehicle: e.payload.vehicle,
        caps: { calls: e.payload.caps.MAX_LLM_CALLS, tokens: e.payload.caps.MAX_RUN_TOKENS },
        eventCount: 1,
      };
    case "step": {
      const next = withStep(v, e.payload.state, (s) => ({ ...s, status: e.payload.status, reason: e.payload.reason ?? s.reason }));
      return { ...next, current: e.payload.status === "running" ? e.payload.state : next.current };
    }
    case "plan":
      return withStep(v, "S4", addLine({ kind: "plan", focus: e.payload.focusComponent, strategy: e.payload.samplingStrategy, hypotheses: e.payload.hypotheses, fallback: e.payload.fallback }));
    case "tool.call":
      return withStep(v, null, addLine({ kind: "tool", callId: e.payload.callId, tool: e.payload.tool, args: e.payload.args }));
    case "tool.result": {
      const target = v.steps.find((s) => s.lines.some((l) => l.kind === "tool" && l.callId === e.payload.callId));
      return withStep(v, target?.state ?? null, (s) => ({
        ...s,
        lines: s.lines.map((l) =>
          l.kind === "tool" && l.callId === e.payload.callId ? { ...l, ok: e.payload.ok, summary: e.payload.summary, truncated: e.payload.truncated } : l,
        ),
      }));
    }
    case "gate.result":
      return withStep(v, null, (s) =>
        e.payload.pass
          ? { ...s, gatesPassed: s.gatesPassed + 1 }
          : { ...s, gatesFailed: s.gatesFailed + 1, lines: [...s.lines, { kind: "gateFail", gate: e.payload.gate, subject: e.payload.subject, reason: e.payload.reason }] },
      );
    case "pivot.decision": {
      const byId = new Map(e.payload.menu.map((m) => [m.optionId, m]));
      return withStep(v, "S7", addLine({
        kind: "pivot",
        chosen: e.payload.chosen.map((c) => ({ ...c, label: byId.get(c.optionId) ? vehicleText(byId.get(c.optionId)!.vehicle) : c.optionId, why: byId.get(c.optionId)?.why ?? "" })),
        declined: e.payload.declined.map((id) => ({ optionId: id, label: byId.get(id) ? vehicleText(byId.get(id)!.vehicle) : id, why: byId.get(id)?.why ?? "" })),
      }));
    }
    case "skeptic.objection": {
      const o: Objection = { id: e.payload.objectionId, severity: e.payload.severity, kind: e.payload.kind, text: e.payload.text, targets: e.payload.targets, resolved: false };
      const next = withStep(v, "S11", addLine({ kind: "objection", id: o.id, severity: o.severity, text: o.text }));
      return { ...next, objections: [...next.objections, o] };
    }
    case "revision":
      return withStep(v, "S12", addLine({ kind: "revision", claimsBefore: e.payload.claimsBefore, claimsAfter: e.payload.claimsAfter, addressed: e.payload.addressed }));
    case "agent.note":
      return withStep(v, null, addLine({ kind: "note", text: e.payload.text }));
    case "verdict":
      return { ...v, verdict: { level: e.payload.verdict, reasons: e.payload.reasons, downgradedBy: e.payload.downgradedBy } };
    case "budget.update":
      return { ...v, budget: { calls: e.payload.calls, tokens: e.payload.tokensIn + e.payload.tokensOut, costEstimateUsd: e.payload.costEstimateUsd, capsHit: e.payload.capsHit } };
    case "run.completed":
      return {
        ...v,
        phase: "done",
        current: null,
        caseFile: e.payload.caseFile,
        checks: e.payload.caseFile.checks,
        objections: e.payload.caseFile.skeptic.objections,
        verdict: e.payload.caseFile.verdict,
      };
    case "run.error":
      return { ...v, phase: "error", current: null, error: { code: e.payload.code, message: e.payload.message, replayUrl: e.payload.replayUrl } };
    default:
      return v;
  }
}

export function stopRun(view: RunView): RunView {
  return {
    ...view,
    phase: "stopped",
    current: null,
    steps: view.steps.map((s) => (s.status === "running" ? { ...s, status: "skipped", reason: "Investigation stopped" } : s)),
  };
}

/** Index of the step to announce / show in the compact strip. */
export function progressOf(view: RunView): { done: number; total: number; currentName: string | null } {
  const done = view.steps.filter((s) => s.status === "done" || s.status === "skipped" || s.status === "failed").length;
  const cur = view.steps.find((s) => s.state === view.current);
  return { done, total: view.steps.length, currentName: cur?.name ?? null };
}

/**
 * Who is working now and who handed the work over, for the orchestration map. `from` is the actor of the
 * most recent finished step before the current one whose actor differs. Skipped steps are not handoffs.
 */
export function handoffOf(view: RunView): { working: ActorLabel | null; from: ActorLabel | null } {
  const idx = view.steps.findIndex((s) => s.state === view.current);
  if (idx < 0) return { working: null, from: null };
  const working = view.steps[idx].actor;
  for (let i = idx - 1; i >= 0; i--) {
    const s = view.steps[i];
    if (s.status === "done" && s.actor !== working) return { working, from: s.actor };
  }
  return { working, from: null };
}

// ---------------------------------------------------------------------------
// Key moments: the agentic story in a few plain lines, derived from the same
// folded state (no new events, no model text). Shown while a run plays and after.
// ---------------------------------------------------------------------------
export interface Moment {
  key: string;
  actor: ActorLabel;
  text: string;
}

const VERDICT_LABEL: Record<Verdict, string> = {
  WARRANTS_ENGINEERING_REVIEW: "Warrants engineering review",
  WATCH: "Watch",
  INSUFFICIENT_EVIDENCE: "Insufficient evidence",
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listText = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

export function keyMoments(view: RunView): Moment[] {
  const step = (id: StateId) => view.steps.find((s) => s.state === id)!;
  const finished = (id: StateId) => ["done", "skipped", "failed"].includes(step(id).status);
  const out: Moment[] = [];

  const plan = step("S4").lines.find((l) => l.kind === "plan");
  if (plan && plan.kind === "plan") {
    const focus = (isComponentGroup(plan.focus) ? COMPONENT_GROUP_NAMES[plan.focus] : plan.focus.replace(/_/g, " ")).toLowerCase();
    out.push({
      key: "plan",
      actor: "Investigator",
      text: plan.fallback
        ? `The plan fell back to the code default: focus on the ${focus}.`
        : `Planned the investigation: focus on the ${focus} and test ${plural(plan.hypotheses.length, "idea")}.`,
    });
  }

  const read = step("S5");
  if (finished("S5") && read.status !== "skipped" && read.gatesPassed + read.gatesFailed > 0) {
    out.push({
      key: "read",
      actor: "Reader",
      text:
        `Quoted ${plural(read.gatesPassed, "owner complaint")} word for word.` +
        (read.gatesFailed > 0 ? ` ${plural(read.gatesFailed, "quote")} failed the exact-match check and ${read.gatesFailed === 1 ? "was" : "were"} dropped.` : ""),
    });
  }

  const pivot = step("S7").lines.find((l) => l.kind === "pivot");
  if (pivot && pivot.kind === "pivot") {
    out.push({
      key: "pivot",
      actor: "Investigator",
      text:
        pivot.chosen.length > 0
          ? `Picked ${listText(pivot.chosen.map((c) => c.label))} to compare` +
            (pivot.declined.length > 0 ? `, and passed on ${plural(pivot.declined.length, "other option")}.` : ".")
          : "Decided no other car needed comparing.",
    });
  } else if (step("S7").status === "skipped") {
    out.push({ key: "pivot", actor: "Investigator", text: `Skipped comparing other cars: ${step("S7").reason ?? "limit reached"}.` });
  }

  const gates = step("S10");
  if (finished("S10") && gates.gatesPassed + gates.gatesFailed > 0) {
    out.push({
      key: "gates",
      actor: "Code",
      text:
        gates.gatesFailed > 0
          ? `Checked every claim against its sources (${plural(gates.gatesPassed + gates.gatesFailed, "check")}) and removed what couldn't be backed up (${plural(gates.gatesFailed, "failed check")}).`
          : `Checked every claim against its sources (${plural(gates.gatesPassed, "check")}), and all of them held up.`,
    });
  }

  if (view.objections.length > 0) {
    const by = (s: string) => view.objections.filter((o) => o.severity === s).length;
    const word = { high: "serious", medium: "moderate", low: "minor" } as const;
    const parts = (["high", "medium", "low"] as const).filter((s) => by(s) > 0).map((s) => `${by(s)} ${word[s]}`);
    out.push({ key: "skeptic", actor: "Skeptic", text: `Gave a second opinion and raised ${plural(view.objections.length, "doubt")} (${parts.join(", ")}).` });
  }

  const rev = step("S12").lines.find((l) => l.kind === "revision");
  if (rev && rev.kind === "revision") {
    out.push({
      key: "revise",
      actor: "Investigator",
      text: `Revised the findings to answer ${plural(rev.addressed.length, "doubt")}: ${plural(rev.claimsBefore, "claim")} before, ${rev.claimsAfter} after.`,
    });
  }

  if (view.verdict) {
    const ceiling = view.caseFile?.verdict.ceiling;
    const label = VERDICT_LABEL[view.verdict.level];
    out.push({
      key: "verdict",
      actor: "Code",
      text:
        ceiling && ceiling !== view.verdict.level
          ? `Set the verdict to ${label}. The evidence alone pointed to ${VERDICT_LABEL[ceiling]}; the second opinion lowered it.`
          : view.verdict.downgradedBy.length > 0
            ? `Set the verdict to ${label}, lowered by the second opinion.`
            : `Set the verdict to ${label}, from the evidence.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Agent conversation: the run as a chat between the agents and the code, for the
// live feed. Built from the folded state; model text appears only where the run
// already emitted it (gated), with evidence ids stripped for readability.
// ---------------------------------------------------------------------------
export interface ChatMessage {
  key: string;
  actor: ActorLabel;
  text: string;
  bullets?: string[];
}

/** Removes ledger references like "(E-001)" or "(E-067..E-072)" from display text. */
export function stripRefs(text: string): string {
  return text
    .replace(/\s*\((?:E-\d{3}(?:\s*(?:\.\.|–|-|,|and|to)\s*E-\d{3})*)\)/g, "")
    .replace(/\bE-\d{3}\b/g, "")
    .replace(/,\s*\)/g, ")")
    .replace(/\(\s*\)/g, "")
    .replace(/\bH(\d)\b/g, "idea $1")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

const labelKey = (label: string) => {
  const [year, ...rest] = label.split(" ");
  return `${rest.join(" ").toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_${year}`;
};
function vehicleFromCheckId(checkId: string, labels: string[]): string {
  const key = checkId.split(":")[1] ?? "";
  const hit = labels.find((l) => labelKey(l) === key);
  return hit ? `the ${hit}` : "another car";
}

/** The car an inspection returned, read from its tool-result summary (code-written JSON). */
function vehicleInSummary(summary?: string): string | undefined {
  const m = summary ? /"vehicle":\{"make":"([^"]+)","model":"([^"]+)","modelYear":(\d{4})\}/.exec(summary) : null;
  return m ? vehicleLabel({ make: m[1], model: m[2], modelYear: Number(m[3]) }) : undefined;
}

export function conversation(view: RunView): ChatMessage[] {
  const step = (id: StateId) => view.steps.find((s) => s.state === id)!;
  const finished = (id: StateId) => ["done", "skipped", "failed"].includes(step(id).status);
  const out: ChatMessage[] = [];
  const pivot = step("S7").lines.find((l) => l.kind === "pivot");
  const known = [
    ...(view.vehicle ? [vehicleLabel(view.vehicle)] : []),
    ...(pivot && pivot.kind === "pivot" ? [...pivot.chosen, ...pivot.declined].map((o) => o.label) : []),
  ];
  const labelOf = (optionId: string) =>
    pivot && pivot.kind === "pivot" ? [...pivot.chosen, ...pivot.declined].find((o) => o.optionId === optionId)?.label : undefined;

  const plan = step("S4").lines.find((l) => l.kind === "plan");
  if (plan && plan.kind === "plan") {
    const focus = (isComponentGroup(plan.focus) ? COMPONENT_GROUP_NAMES[plan.focus] : plan.focus).toLowerCase();
    out.push({
      key: "plan",
      actor: "Investigator",
      text: plan.hypotheses.length ? `My plan: focus on the ${focus}. Here's what I'll test:` : `My plan: focus on the ${focus}.`,
      bullets: plan.hypotheses.map((h) => stripRefs(h.text)),
    });
  }
  const read = step("S5");
  if (finished("S5") && read.gatesPassed + read.gatesFailed > 0) {
    out.push({
      key: "read",
      actor: "Reader",
      text:
        `I read the owner complaints and quoted ${read.gatesPassed} of them word for word.` +
        (read.gatesFailed > 0 ? ` ${plural(read.gatesFailed, "quote")} didn't match exactly, so the code threw ${read.gatesFailed === 1 ? "it" : "them"} out.` : ""),
    });
  }
  if (finished("S6") && step("S6").status === "done") out.push({ key: "checks1", actor: "Code", text: "Answered the three questions for this car." });

  for (const l of step("S7").lines) {
    if (l.kind === "tool" && l.tool === "nhtsa_inspect_vehicle") {
      const label = labelOf(String(l.args.optionId ?? "")) ?? vehicleInSummary(l.summary);
      out.push({ key: `inspect-${l.callId}`, actor: "Investigator", text: label ? `Let me look at the ${label}.` : "Let me look at the next car on the list." });
    }
  }
  if (pivot && pivot.kind === "pivot") {
    for (const c of pivot.chosen) {
      // Drop a leading repeat of the car's name ("2021 Ford Escape: …") from the rationale.
      const why = stripRefs(c.rationale).replace(/^[^:]{3,40}:\s*/, (m) => (c.label.includes(m.replace(/:\s*$/, "").split(" ").slice(-1)[0]) ? "" : m));
      out.push({ key: `pick-${c.optionId}`, actor: "Investigator", text: `I'll compare the ${c.label}. ${why.charAt(0).toUpperCase()}${why.slice(1)}` });
    }
    if (pivot.declined.length) out.push({ key: "declined", actor: "Investigator", text: `No need to check ${listText(pivot.declined.map((d) => d.label))}.` });
  }
  if (finished("S8") && step("S8").status === "done") out.push({ key: "checks2", actor: "Code", text: "Answered the same three questions for the cars it picked." });

  const gates = step("S10");
  if (finished("S10") && gates.gatesPassed + gates.gatesFailed > 0) {
    out.push({
      key: "gates",
      actor: "Code",
      text:
        gates.gatesFailed > 0
          ? `Checked every finding against its sources. ${plural(gates.gatesFailed, "check")} failed, so those parts were removed.`
          : "Checked every finding against its sources. All of them held up.",
    });
  }

  for (const l of step("S11").lines) {
    if (l.kind === "tool") {
      const text =
        l.tool === "case_recheck"
          ? `Let me recheck "${QUESTIONS[String(l.args.checkId ?? "A")[0] as "A" | "B" | "C"] ?? "that answer"}" for ${vehicleFromCheckId(String(l.args.checkId ?? ""), known)}.`
          : l.tool === "nhtsa_read_complaints"
            ? `Let me read ${plural(Array.isArray(l.args.odiNumbers) ? l.args.odiNumbers.length : 1, "of the cited complaints", "of the cited complaints")} myself.`
            : l.tool === "case_get_ledger"
              ? `Let me look up ${plural(Array.isArray(l.args.ids) ? l.args.ids.length : 1, "source")} behind the findings.`
              : "Let me check something.";
      out.push({ key: `sk-${l.callId}`, actor: "Skeptic", text });
    }
  }
  const doubtLines = new Map<string, { key: string; count: number }>();
  for (const o of view.objections) {
    const text = `${DOUBT[o.severity].word}: ${DOUBT_KIND[o.kind] ?? stripRefs(o.text)}`;
    const seen = doubtLines.get(text);
    if (seen) seen.count++;
    else doubtLines.set(text, { key: `doubt-${o.id}`, count: 1 });
  }
  for (const [text, { key, count }] of doubtLines) out.push({ key, actor: "Skeptic", text: count > 1 ? `${text} (raised ${count} times)` : text });
  const rev = step("S12").lines.find((l) => l.kind === "revision");
  if (rev && rev.kind === "revision") {
    out.push({ key: "revise", actor: "Investigator", text: `Fair points. I revised the findings: ${plural(rev.claimsBefore, "claim")} before, ${rev.claimsAfter} after.` });
  }
  const verdict = keyMoments(view).find((m) => m.key === "verdict");
  if (verdict) out.push({ key: "verdict", actor: "Code", text: verdict.text });
  return out;
}
