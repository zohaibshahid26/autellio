import { describe, expect, it } from "vitest";
import { gateNumbers, gatePii, gateQuote, gateRefs, gateWording } from "@/lib/gates";
import { SubmitBrief, SubmitPlan, SubmitTags, validateArgs } from "@/lib/gates/schemas";
import type { LedgerEntry } from "@/lib/events/types";
import { Ledger } from "@/lib/ledger/ledger";

const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: "E-001",
  kind: "count",
  label: "Complaints after the remedy date that mention a recall repair, 2022 Ford Escape",
  value: 62,
  sources: [{ type: "odi", id: "11780071" }, { type: "campaign", id: "22V859000" }],
  producedBy: "defectMath.postRemedy",
  check: "B",
  ...over,
});

function ledgerWith() {
  const l = new Ledger();
  l.add({ kind: "count", label: "B count", value: 62, producedBy: "defectMath.postRemedy", check: "B" }); // E-001
  l.add({ kind: "count", label: "C count", value: 28, producedBy: "defectMath.signalShape", check: "C" }); // E-002
  l.add({ kind: "count", label: "overview", value: 90, producedBy: "defectMath.incidents" }); // E-003
  return l;
}

describe("G1_REFS", () => {
  const l = ledgerWith();
  it.each([
    [{ ledgerRefs: ["E-001"], check: "B" as const }],
    [{ ledgerRefs: ["E-003"] }],
    [{ ledgerRefs: ["E-001", "E-002"], check: "C" as const }],
  ])("passes %j", (c) => expect(gateRefs(c, l).pass).toBe(true));
  it.each([
    [{ ledgerRefs: [] as string[] }],
    [{ ledgerRefs: ["E-999"] }],
    [{ ledgerRefs: ["E-003"], check: "B" as const }], // claims B, cites no B entry
  ])("fails %j", (c) => expect(gateRefs(c, l).pass).toBe(false));
});

describe("G2_NUMBERS", () => {
  const cited = [entry({}), entry({ id: "E-002", kind: "date", label: "Estimated remedy-available date", value: "2023-01-02", sources: [] })];
  it.each([
    "62 complaints after the remedy date mention a recall repair (E-001).",
    "Complaints for the 2022 and 2021 model years continue after 2023-01-02.",
    "ODI 11780071 describes the same symptom; 2 checks flagged.",
    "The 1.5L engine and recall 22V859000 appear in the evidence.",
  ])("passes: %s", (text) => expect(gateNumbers(text, cited, [2022, 2021]).pass).toBe(true));
  it.each([
    ["63 complaints mention a recall repair.", "un-ledgered number"],
    ["About 40% of complaints mention a repair.", "percent"],
    ["Complaints continue after 2023-02-01.", "un-ledgered date"],
    ["4 checks flagged.", "check count above 3"],
  ])("fails: %s (%s)", (text) => expect(gateNumbers(text, cited, [2022]).pass).toBe(false));
});

describe("G3_QUOTE", () => {
  const narratives = new Map([["11780071", "The recall repair was done in May.   Two weeks later the engine stalled again on the highway."]]);
  it.each([
    "the engine stalled again",
    "THE RECALL REPAIR WAS DONE IN MAY.",
    "done in May. Two weeks later", // whitespace collapsed on both sides
  ])("passes %j", (quote) => expect(gateQuote({ odi: "11780071", quote }, narratives).pass).toBe(true));
  it.each([
    ["the engine died again", "paraphrase"],
    ["stalled", "too short"],
    ["the dealer [NAME] said it was fine", "redaction token"],
  ])("fails %j (%s)", (quote) => expect(gateQuote({ odi: "11780071", quote }, narratives).pass).toBe(false));
  it("fails for an ODI that wasn't in the batch", () => {
    expect(gateQuote({ odi: "99999999", quote: "the engine stalled again" }, narratives).pass).toBe(false);
  });
});

describe("G4_WORDING", () => {
  it.each([
    "62 complaints after the remedy date mention a recall repair.",
    "This pattern warrants engineering review.",
    "Complaints report stalling alongside fuel leaks.",
  ])("passes claim: %s", (t) => expect(gateWording(t, "claim").pass).toBe(true));
  it.each([
    "The fuel injector defect is confirmed.",
    "The leak caused engine fires.",
    "The failure rate is high.",
    "This is a dangerous vehicle.",
    "The recall failed.",
    "NHTSA confirms the problem.",
  ])("fails claim: %s", (t) => expect(gateWording(t, "claim").pass).toBe(false));
  it("allows causal and rate words in Skeptic objections, but not other banned rows", () => {
    expect(gateWording("The rise may be due to a reporting spike; no rate can be computed.", "objection").pass).toBe(true);
    expect(gateWording("No root cause is established.", "objection").pass).toBe(true);
    expect(gateWording("This proves nothing.", "objection").pass).toBe(false);
    expect(gateWording("The leak caused engine fires.", "claim").pass).toBe(false);
  });
});

describe("G5_PII", () => {
  const allowed = new Set(["11780071"]);
  it.each([
    "ODI 11780071 describes the stall.",
    "Complaints mention the 2022 Ford Escape.",
    "The service advisor said the part was on order.",
  ])("passes %j", (t) => expect(gatePii(t, allowed, ["FORD", "ESCAPE"]).pass).toBe(true));
  it.each([
    "Call (555) 013-2468 for details.",
    "Email jdoe.test@example.com.",
    "ODI 12345678 is not in the ledger.", // unknown 8-digit id reads as an ID
    "The service advisor named Jordan Testperson agreed.",
  ])("fails %j", (t) => expect(gatePii(t, allowed).pass).toBe(false));
});

describe("G6_SCHEMA", () => {
  it("accepts a valid plan and rejects unknown keys, bad enums, and bad JSON", () => {
    expect(validateArgs(SubmitPlan, { focusComponent: "FUEL", hypotheses: [], samplingStrategy: "recent" }).ok).toBe(true);
    expect(validateArgs(SubmitPlan, { focusComponent: "FUEL", hypotheses: [], samplingStrategy: "recent", x: 1 }).ok).toBe(false);
    expect(validateArgs(SubmitPlan, { focusComponent: "WARP_DRIVE", hypotheses: [], samplingStrategy: "recent" }).ok).toBe(false);
    expect(validateArgs(SubmitPlan, "{not json").ok).toBe(false);
  });

  it("enforces brief and tag limits", () => {
    const claim = { text: "x", ledgerRefs: ["E-001"] };
    expect(validateArgs(SubmitBrief, { claims: [claim] }).ok).toBe(true);
    expect(validateArgs(SubmitBrief, { claims: Array(9).fill(claim) }).ok).toBe(false);
    expect(validateArgs(SubmitBrief, { claims: [{ text: "x", ledgerRefs: ["14"] }] }).ok).toBe(false);
    const tag = { odi: "11780071", failureMode: "leak", repairMentioned: true, recurrenceAfterRepair: false, quote: "fuel was leaking badly" };
    expect(validateArgs(SubmitTags, { tags: [tag] }).ok).toBe(true);
    expect(validateArgs(SubmitTags, { tags: [{ ...tag, quote: "short" }] }).ok).toBe(false);
  });
});
