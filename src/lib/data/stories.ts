/**
 * The question each preset case was chosen to answer (SPEC §9), keyed by `presets.json` `story`.
 * Plain words and no numbers: every number on screen comes from code.
 */
const STORY: Record<string, string> = {
  "after-the-fix": "Do complaints keep arriving after the recall fix?",
  "recall-coverage": "Do complaints pile up where no recall reaches?",
  control: "A quiet car, to show the app says so when the evidence is thin.",
  "several-fixes": "Three fuel-system recalls: did any of them fix the problem?",
};

export function storyFor(key: string): string {
  return STORY[key] ?? "";
}
