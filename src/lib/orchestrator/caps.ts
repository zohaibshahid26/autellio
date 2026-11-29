/** Cap identifiers shared by the budget, events, and case file (ARCHITECTURE §4). */
export type CapId = "ROUNDS" | "BRANCHES" | "REVISIONS" | "LLM_CALLS" | "RUN_TOKENS" | "NARRATIVES";

export const CAP_IDS: readonly CapId[] = ["ROUNDS", "BRANCHES", "REVISIONS", "LLM_CALLS", "RUN_TOKENS", "NARRATIVES"];
