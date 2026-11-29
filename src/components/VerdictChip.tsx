import { VERDICT_COPY, type Verdict } from "@/lib/config";

const LOOK: Record<Verdict, string> = {
  WARRANTS_ENGINEERING_REVIEW: "bg-telltale-red text-white",
  WATCH: "bg-telltale-amber text-ink",
  INSUFFICIENT_EVIDENCE: "bg-steel text-ink",
};

/**
 * A small hang-tag for the verdict, used where the full Verdict Tag would be too big (docket rows,
 * the case title block). Same fills as the tag; the word always travels with the color.
 */
export function VerdictChip({ level }: { level: Verdict | null }) {
  if (!level) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-r-[3px] border border-dashed border-rule py-0.5 pl-2.5 pr-2 text-small text-graphite [clip-path:polygon(7px_0,100%_0,100%_100%,7px_100%,0_50%)]">
        Verdict pending
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-r-[3px] py-0.5 pl-3 pr-2 text-small font-medium [clip-path:polygon(8px_0,100%_0,100%_100%,8px_100%,0_50%)] ${LOOK[level]}`}
    >
      {VERDICT_COPY[level].label}
    </span>
  );
}
