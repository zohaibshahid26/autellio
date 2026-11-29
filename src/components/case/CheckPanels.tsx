"use client";

import { COPY } from "@/lib/config";
import type { CaseFile, CheckResult, LedgerEntry } from "@/lib/events/types";
import { CaseSection } from "./CaseSection";
import { EvidenceChip } from "./EvidenceChip";
import { fmtInt, sameVehicle, vehicleText } from "./format";
import { plainLabel } from "@/lib/client/plainWords";
import { NhtsaText } from "../Term";

const PANEL: Record<"A" | "B" | "C", { name: string; keys: [string, string][] }> = {
  A: {
    name: "Does a recall cover the problem?",
    keys: [
      ["largestGapComplaints", "Complaints outside recall coverage"],
      ["vehiclesExamined", "Vehicles examined"],
      ["vehiclesCovered", "With a recall for this component"],
    ],
  },
  B: {
    name: "Did the recall fix work?",
    keys: [
      ["afterRemedyMentioningRepair", "Later complaints that mention a recall repair"],
      ["filedAfterRemedy", "All complaints after the remedy date"],
      ["verifiedRecurrenceQuotes", "Verified quotes: problem returned after repair"],
    ],
  },
  C: {
    name: "Is it a lasting problem or a short burst?",
    keys: [
      ["complaintsWithDate", "Complaints with a filing date"],
      ["activeMonths", "Months with complaints"],
      ["busiestWindowComplaints", "In the busiest 6 weeks"],
    ],
  },
};

const THRESHOLD_TEXT: Record<string, string> = {
  SCOPE_MIN_COMPLAINTS: "complaints needed in an uncovered vehicle",
  SCOPE_NO_RECALL_MIN: "complaints needed when no examined vehicle has a recall",
  REMEDY_LAG_DAYS: "days added to the recall report date to estimate the remedy date",
  POST_REMEDY_MIN: "later complaints mentioning a recall repair needed",
  RECURRENCE_QUOTES_MIN: "verified recurrence quotes needed",
  SPIKE_WINDOW_DAYS: "days in the busiest-window test",
  SPIKE_SHARE: "share of complaints in that window that counts as a spike",
  SPIKE_MAX_ACTIVE_MONTHS: "active months below which a burst counts as a spike",
  SUSTAINED_MIN_ACTIVE_MONTHS: "active months needed for a sustained signal",
  SUSTAINED_MIN_QUARTERS: "calendar quarters needed for a sustained signal",
  SUSTAINED_MIN_COMPLAINTS: "complaints needed for a sustained signal",
  RECALL_ALIGNED_DAYS: "days after a recall report that make a spike recall-aligned",
};

/** The final result of one check for the base vehicle (the last one computed). */
export function baseCheckOf(caseFile: CaseFile | null, id: "A" | "B" | "C"): CheckResult | undefined {
  const base = caseFile?.vehicle;
  return base ? [...caseFile.checks].reverse().find((c) => c.check === id && sameVehicle(c.vehicle, base)) : undefined;
}

export const CHECK_NAMES = { A: PANEL.A.name, B: PANEL.B.name, C: PANEL.C.name };

function refFor(check: CheckResult, key: string): string | undefined {
  const idx = Object.keys(check.numbers).indexOf(key);
  return idx >= 0 ? check.ledgerRefs[idx] : undefined;
}

function Status({ check }: { check: CheckResult | undefined }) {
  if (!check) return <p className="text-small text-graphite">– Not run</p>;
  return check.flagged ? (
    <p className="text-small font-medium text-amber-ink">▲ Flagged</p>
  ) : (
    <p className="text-small text-graphite">○ Not flagged</p>
  );
}

export function CheckPanels({
  caseFile,
  highlight,
  onEvidence,
}: {
  caseFile: CaseFile | null;
  highlight: string[];
  onEvidence: (ids: string[], el: HTMLElement) => void;
}) {
  if (!caseFile) return null;
  const checks = caseFile.checks;
  const base = caseFile.vehicle;
  const baseCheck = (id: "A" | "B" | "C") => baseCheckOf(caseFile, id);
  const others = (id: "A" | "B" | "C") => checks.filter((c) => c.check === id && !sameVehicle(c.vehicle, base));
  const hl = new Set(highlight);
  const quotes: LedgerEntry[] = caseFile.ledger.filter((e) => e.kind === "quote");
  const examined = caseFile.vehiclesExamined.length;

  return (
    <CaseSection
      id="checks"
      n={3}
      title="The three questions"
      meta={<p>Computed by code on {examined} vehicle{examined === 1 ? "" : "s"}. The base vehicle comes first.</p>}
    >
      <div className="grid divide-y divide-rule border-t border-rule md:grid-cols-3 md:divide-x md:divide-y-0">
        {(["A", "B", "C"] as const).map((id) => {
          const c = baseCheck(id);
          const more = others(id);
          return (
            <div key={id} className={`flex flex-col gap-4 border-t-[3px] px-6 py-5 ${c?.flagged ? "border-t-amber-ink" : "border-t-transparent"}`}>
              <div>
                <h3 className="text-h3 font-medium">{PANEL[id].name}</h3>
                <Status check={c} />
                {c ? <p className="mt-1 text-small"><NhtsaText>{plainLabel(c.label)}</NhtsaText></p> : null}
              </div>
              {c ? (
                <dl className="divide-y divide-rule border-y border-rule">
                  {PANEL[id].keys
                    .filter(([k]) => k in c.numbers)
                    .map(([k, label]) => {
                      const ref = refFor(c, k);
                      return (
                        <div key={k} className="anim-value grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 py-2.5">
                          <dt className="text-small text-graphite">{label}</dt>
                          <dd className="tnum text-right text-h3 font-medium">{fmtInt(c.numbers[k])}</dd>
                          {ref ? (
                            <dd className="col-span-2 -mt-1">
                              <EvidenceChip label={ref} pressed={hl.has(ref)} ariaLabel={`Evidence ${ref}: ${label}`} onClick={(el) => onEvidence([ref], el)} />
                            </dd>
                          ) : null}
                        </div>
                      );
                    })}
                </dl>
              ) : (
                <p className="text-small text-graphite">Results appear when the investigation finishes.</p>
              )}
              {id === "B" ? <p className="text-small text-graphite">{COPY.REMEDY_PROXY}</p> : null}
              {id === "B" && quotes.length > 0 ? (
                <div className="grid gap-2">
                  <p className="text-small font-medium">Owner&apos;s words (verified quote)</p>
                  {quotes.slice(0, 2).map((q) => (
                    <blockquote key={q.id} className="border-l-2 border-rule pl-3 text-[15px] italic leading-6">
                      &ldquo;{String(q.value)}&rdquo;
                      <span className="ml-2 not-italic">
                        <EvidenceChip label={q.id} pressed={hl.has(q.id)} ariaLabel={`Evidence ${q.id}: verified quote`} onClick={(el) => onEvidence([q.id], el)} />
                      </span>
                    </blockquote>
                  ))}
                </div>
              ) : null}
              {more.length > 0 ? (
                <div>
                  <h4 className="text-small font-medium">Other vehicles examined</h4>
                  <ul className="mt-1 divide-y divide-rule border-t border-rule text-small">
                    {more.map((m) => (
                      <li key={m.id} className="py-1.5">
                        <p>{vehicleText(m.vehicle)}</p>
                        <p className={m.flagged ? "font-medium text-amber-ink" : "text-graphite"}>
                          {m.flagged ? "▲ Flagged: " : "○ "}
                          {m.label}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {c ? (
                <details className="text-small text-graphite">
                  <summary className="cursor-pointer text-chassis">How this is decided</summary>
                  <ul className="mt-2 grid gap-1">
                    {Object.entries(c.thresholds).map(([k, v]) => (
                      <li key={k}>
                        <span className="tnum font-medium text-ink">{v}</span> {THRESHOLD_TEXT[k] ?? k}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          );
        })}
      </div>
    </CaseSection>
  );
}
