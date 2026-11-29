/**
 * Narrative sample selection (AGENTS §2 step 3). The Investigator picks a
 * strategy; code picks the ODI numbers. Deterministic: ties break by ODI ascending.
 */
import type { SamplingStrategy } from "../events/types";
import type { ComponentGroup } from "../ingest/components";
import type { CleanComplaint } from "../ingest/types";
import { complaintsInGroup } from "./incidents";
import { mentionsRecallRepair } from "./postRemedy";
import type { VehicleData } from "./types";

export const SAMPLING_STRATEGIES: readonly SamplingStrategy[] = ["post_remedy", "recall_mentions", "severity", "recent"];

const byNewestThenOdi = (a: CleanComplaint, b: CleanComplaint) =>
  (b.filedDate ?? "").localeCompare(a.filedDate ?? "") || Number(a.odi) - Number(b.odi);

function severity(c: CleanComplaint): number {
  return (c.deaths > 0 ? 8 : 0) + (c.fire ? 4 : 0) + (c.crash ? 2 : 0) + (c.injuries > 0 ? 1 : 0);
}

/**
 * @param remedyAvailableDate for post_remedy: the focus recall's estimated remedy date (or null).
 * @param exclude ODI numbers already coded this run.
 */
export function selectSample(
  data: VehicleData,
  group: ComponentGroup,
  strategy: SamplingStrategy,
  n: number,
  remedyAvailableDate: string | null,
  exclude: ReadonlySet<string> = new Set(),
): CleanComplaint[] {
  if (n <= 0) return [];
  const pool = complaintsInGroup(data.complaints, group).filter((c) => !exclude.has(c.odi) && c.narrative.length > 0);
  let primary: CleanComplaint[];
  switch (strategy) {
    case "post_remedy":
      primary = remedyAvailableDate
        ? pool.filter((c) => c.filedDate !== null && c.filedDate > remedyAvailableDate).sort(byNewestThenOdi)
        : [];
      // Within post-remedy complaints, recall-repair mentions come first.
      primary.sort((a, b) => Number(mentionsRecallRepair(b.narrative)) - Number(mentionsRecallRepair(a.narrative)));
      break;
    case "recall_mentions":
      primary = pool.filter((c) => mentionsRecallRepair(c.narrative)).sort(byNewestThenOdi);
      break;
    case "severity":
      primary = pool.filter((c) => severity(c) > 0).sort((a, b) => severity(b) - severity(a) || byNewestThenOdi(a, b));
      break;
    case "recent":
    default:
      primary = [...pool].sort(byNewestThenOdi);
  }
  // Top up from the most recent complaints so a narrow strategy still fills the sample.
  const chosen = new Map(primary.slice(0, n).map((c) => [c.odi, c]));
  for (const c of [...pool].sort(byNewestThenOdi)) {
    if (chosen.size >= n) break;
    if (!chosen.has(c.odi)) chosen.set(c.odi, c);
  }
  return [...chosen.values()];
}

export function batches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
