/**
 * Plain words for internal names (DESIGN §6.33). The engine and the recordings keep their technical
 * strings (they are part of the audit trail and can't be edited); these helpers translate them at display
 * time only. Pure, so they're unit-tested.
 */
import type { ActorLabel } from "./runView";

/** What each actor is called on screen. "Code" reads like source code to a non-technical reader. */
export const ACTOR_NAME: Record<ActorLabel, string> = {
  Investigator: "Investigator",
  Reader: "Reader",
  Skeptic: "Skeptic",
  Code: "Orchestrator",
};

/** Who produced a ledger entry, in words: the module names stay in the JSON export. */
const PRODUCED_BY: Record<string, string> = {
  "defectMath.incidents": "Counted by the orchestrator",
  "defectMath.scope": "Recall-coverage check, by the orchestrator",
  "defectMath.postRemedy": "After-the-fix check, by the orchestrator",
  "defectMath.signalShape": "Lasting-or-burst check, by the orchestrator",
  "reader+gate.G3": "Reader's quote, checked word for word",
};

export function producedByLabel(producedBy: string): string {
  return PRODUCED_BY[producedBy] ?? "Computed by the orchestrator";
}

/** Code-written labels in everyday words: "remedy" is "fix", and "ODI" is an NHTSA complaint number. */
export function plainLabel(label: string): string {
  return label
    .replace(/\bpost-remedy\b/gi, "after-the-fix")
    .replace(/\bremedy\b/g, "fix")
    .replace(/\bRemedy\b/g, "Fix")
    .replace(/\bODI (\d{6,9})\b/g, "NHTSA complaint $1");
}

/** Why a step was skipped or failed, without engine terms ("token limit", "call limit", "brief"). */
export function plainReason(reason: string): string {
  return reason
    .replace(/\bToken limit reached\b/g, "This run's AI budget ran out")
    .replace(/\btoken limit reached\b/g, "this run's AI budget was used up")
    .replace(/\bCall limit reached\b/g, "This run's limit on AI calls was reached")
    .replace(/\bcall limit reached\b/g, "this run's limit on AI calls was reached")
    .replace(/\bthe brief\b/g, "the findings");
}
