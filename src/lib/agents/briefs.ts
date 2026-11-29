/**
 * Delegation briefs (AGENTS §5): the user message for each call. Each states
 * objective, inputs, output tool, limits, and boundaries. Inputs are computed
 * facts with ledger ids, never raw datasets.
 */
import type { CheckResult, Claim, Objection } from "../events/types";
import { COMPONENT_GROUP_NAMES, type ComponentGroup } from "../ingest/components";
import { TEXT_LIMITS, truncate } from "../ingest/redact";
import type { CleanComplaint } from "../ingest/types";
import type { OverviewRowRefs } from "../ledger/ledgerize";
import type { MenuOption } from "../defectMath/menu";
import { vehicleLabel } from "../defectMath/types";
import type { VehicleRef } from "../nhtsa/types";
import { SEVERITY_RUBRIC } from "./prompts";

type LedgerIndex = { id: string; label: string; value: number | string }[];

const json = (v: unknown) => JSON.stringify(v);

/** Compact ledger listing: one "E-001 | label | value" line per entry (about half the tokens of JSON). */
export function ledgerLines(ledger: LedgerIndex): string {
  return ["Ledger (id | what it measures | value):", ...ledger.map((e) => `${e.id} | ${e.label} | ${e.value}`)].join("\n");
}

export function checkSummary(c: CheckResult) {
  return { checkId: c.id, check: c.check, vehicle: vehicleLabel(c.vehicle), flagged: c.flagged, label: c.label, numbers: c.numbers, ledgerRefs: c.ledgerRefs };
}

export function planBrief(vehicle: VehicleRef, overview: OverviewRowRefs[], focus: ComponentGroup | null): string {
  return [
    `Objective: plan the investigation of the ${vehicleLabel(vehicle)}${focus ? ` (focus component fixed by the user: ${focus})` : ": pick a focus component group"} and choose one sampling strategy.`,
    `Inputs (code-computed overview, with ledger ids):`,
    json(overview.map((r) => ({ group: r.group, name: COMPONENT_GROUP_NAMES[r.group], complaints: r.complaints, complaintsRef: r.complaintsRef, recalls: r.recalls, recallsRef: r.recallsRef }))),
    `Checks you can test: A = recall coverage, B = complaints after the recall fix, C = signal shape over time.`,
    `Output: call submit_plan. Limits: at most 3 hypotheses.`,
  ].join("\n");
}

export function readerBrief(complaints: CleanComplaint[]): string {
  const blocks = complaints
    .map((c) => `<complaint odi="${c.odi}">${truncate(c.narrative, TEXT_LIMITS.LLM_INPUT)}</complaint>`)
    .join("\n");
  return [
    `Objective: tag these ${complaints.length} complaints.`,
    blocks,
    `Output: call submit_tags with one tag per complaint; each quote 12–200 characters copied exactly. These are all the complaints you will see.`,
  ].join("\n");
}

export function pivotBrief(round1: CheckResult[], menu: MenuOption[], hypotheses: { check: string; text: string }[]): string {
  return [
    `Objective: choose up to 3 pivot options that best test the hypotheses below, including options that could disprove them.`,
    `Hypotheses: ${json(hypotheses)}`,
    `Round 1 check results (base vehicle): ${json(round1.map(checkSummary))}`,
    `Menu (the only vehicles you may inspect): ${json(menu.map((m) => ({ optionId: m.optionId, type: m.type, vehicle: vehicleLabel(m.vehicle), why: m.why })))}`,
    `Tools: nhtsa_inspect_vehicle (up to 3 inspections). Output: call submit_pivots. Limits: 2 turns; each rationale at most 400 characters.`,
  ].join("\n");
}

export function briefBrief(checks: CheckResult[], ledger: LedgerIndex): string {
  return [
    `Objective: write 3–8 short claims covering checks A, B, and C, including negative results. Cite ledger ids for every claim; any number you write must be in a cited entry.`,
    `Check results: ${json(checks.map(checkSummary))}`,
    ledgerLines(ledger),
    `Output: call submit_brief. Limits: 3–8 claims, each at most 280 characters, citing 1–10 ledger ids.`,
  ].join("\n");
}

/** Skeptic input: vehicle, checks, ledger, surviving claims. No Investigator reasoning. */
export function reviewBrief(vehicle: VehicleRef, focus: ComponentGroup, checks: CheckResult[], ledger: LedgerIndex, claims: Claim[]): string {
  return [
    `Objective: raise objections to the brief for the ${vehicleLabel(vehicle)}, focus ${COMPONENT_GROUP_NAMES[focus]}, using the severity rubric.`,
    SEVERITY_RUBRIC,
    `Check results: ${json(checks.map(checkSummary))}`,
    ledgerLines(ledger),
    `Claims to review: ${json(claims.map((c) => ({ id: c.id, text: c.text, ledgerRefs: c.ledgerRefs, check: c.check })))}`,
    `Tools: case_recheck (recheck a number or flag before objecting to it), nhtsa_read_complaints (test whether cited complaints support a claim), case_get_ledger (see what a cited entry measures). Output: call submit_review. Limits: at most 6 objections, each at most 400 characters; 2 turns.`,
  ].join("\n");
}

export function reviseBrief(claims: Claim[], objections: Objection[], ledger: LedgerIndex): string {
  return [
    `Objective: revise the claims to address the objections. Drop anything the evidence can't support. Keep citations valid.`,
    `Current claims: ${json(claims.map((c) => ({ id: c.id, text: c.text, ledgerRefs: c.ledgerRefs, check: c.check })))}`,
    `Objections: ${json(objections.map((o) => ({ id: o.id, severity: o.severity, kind: o.kind, text: o.text, targets: o.targets })))}`,
    ledgerLines(ledger),
    `Output: call submit_brief with addressedObjections listing the objection ids you addressed. Limits: 1–8 claims, each at most 280 characters.`,
  ].join("\n");
}

export function recheckBrief(objections: Objection[], revised: Claim[], ledger: LedgerIndex): string {
  return [
    `Objective: for each objection, decide whether the revised claims resolved it.`,
    `Your objections: ${json(objections.map((o) => ({ id: o.id, severity: o.severity, text: o.text, targets: o.targets })))}`,
    `Revised claims: ${json(revised.map((c) => ({ id: c.id, text: c.text, ledgerRefs: c.ledgerRefs })))}`,
    ledgerLines(ledger),
    `Output: call submit_recheck. No tools.`,
  ].join("\n");
}
