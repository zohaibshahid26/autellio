import type { ReactNode } from "react";

/**
 * One numbered section of the case file document (DESIGN §6.13). Sections share one sheet and are
 * separated by rules, so the case reads as a single document rather than a stack of boxes.
 * The heading id is `${id}-heading`; the section id is the anchor the section index links to.
 */
export function CaseSection({ id, n, title, meta, children }: { id: string; n: number; title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="border-t border-rule">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 pb-4 pt-7">
        <h2 id={`${id}-heading`} className="flex items-baseline gap-3 font-display text-h2 tracking-[-0.01em]">
          <span className="tnum w-6 text-h3 text-graphite" aria-hidden="true">
            {n}
          </span>
          {title}
        </h2>
        {meta ? <div className="text-small text-graphite">{meta}</div> : null}
      </header>
      {children}
    </section>
  );
}

/** The order of the case file. The section index and the idle contents list both read from it. */
export const CASE_SECTIONS = [
  { id: "verdict", title: "The answer", blurb: "The verdict, what it means for you, and a plain answer to each question." },
  { id: "skeptic", title: "Second opinion", blurb: "Every doubt the second-opinion agent raised, and whether it lowered the verdict." },
  { id: "checks", title: "The three questions", blurb: "Recall coverage, whether the fix worked, and how complaints build up, with the numbers." },
  { id: "timeline", title: "Complaints over time", blurb: "Monthly complaints with recall and estimated remedy dates." },
  { id: "brief", title: "What we found", blurb: "The investigator's findings. Select one to see its sources." },
  { id: "ledger", title: "Sources", blurb: "Every number, traced to the NHTSA complaints and recalls behind it." },
] as const;
