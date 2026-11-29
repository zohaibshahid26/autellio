"use client";

import type { CaseFile, Objection } from "@/lib/events/types";
import { CaseSection } from "./CaseSection";
import { EvidenceChip } from "./EvidenceChip";
import { SEVERITY_GLYPH, SEVERITY_WORD } from "./SkepticReview";

function MarginNote({ o }: { o: Objection }) {
  return (
    <div className={`border-l-2 pl-3 text-small ${o.severity === "high" ? "border-telltale-red" : "border-redpencil/50"}`}>
      <p className="font-medium text-redpencil">
        {SEVERITY_GLYPH[o.severity]} {SEVERITY_WORD[o.severity]} <span className="code text-[13px] font-normal text-graphite">{o.id}</span>
      </p>
      <p className="mt-0.5 text-graphite">{o.resolved ? "✓ Resolved after revision" : "Unresolved"}. Details in the second opinion.</p>
    </div>
  );
}

/**
 * The cited brief (DESIGN §6.7). Clicking a claim selects all of its evidence; clicking a chip selects
 * one entry. Margin notes appear only for objections that target a surviving claim; the full objections
 * live in the Skeptic review sheet.
 */
export function ClaimsWithMargin({
  caseFile,
  highlight,
  onEvidence,
}: {
  caseFile: CaseFile | null;
  highlight: string[];
  onEvidence: (ids: string[], el: HTMLElement) => void;
}) {
  if (!caseFile) return null;
  const claims = caseFile.brief.claims;
  const claimIds = new Set(claims.map((c) => c.id));
  const objections = caseFile.skeptic.objections;
  const firstTarget = (o: Objection) => o.targets.find((t) => claimIds.has(t));
  const hasMargin = objections.some((o) => firstTarget(o));
  const hl = new Set(highlight);
  const sameSet = (refs: string[]) => refs.length === hl.size && refs.every((r) => hl.has(r));

  return (
    <CaseSection
      id="brief"
      n={5}
      title="What we found"
      meta={<p>{caseFile.brief.revised ? "Revised once after the second opinion." : "Not revised."} Select a finding to see its sources.</p>}
    >
      <ol className="divide-y divide-rule border-t border-rule">
        {claims.map((c, i) => {
          const notes = objections.filter((o) => firstTarget(o) === c.id);
          const selected = hl.size > 0 && sameSet(c.ledgerRefs);
          return (
            <li key={c.id} className={`grid gap-3 px-6 py-4 ${hasMargin ? "md:grid-cols-[minmax(0,1fr)_240px] md:gap-6" : ""}`}>
              <div className="flex gap-3">
                <span className="tnum w-5 shrink-0 pt-px text-graphite">{i + 1}</span>
                <div className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={(e) => onEvidence(c.ledgerRefs, e.currentTarget)}
                    className={`prose-measure -mx-1.5 rounded-[4px] px-1.5 py-0.5 text-left transition-colors duration-100 ${
                      selected ? "bg-chassis-tint" : "hover:bg-vellum"
                    }`}
                  >
                    {c.text}
                  </button>
                  <p className="mt-1.5 flex flex-wrap gap-1.5">
                    {c.ledgerRefs.map((id) => (
                      <EvidenceChip key={id} label={id} pressed={hl.has(id)} ariaLabel={`Show evidence ${id}`} onClick={(el) => onEvidence([id], el)} />
                    ))}
                  </p>
                </div>
              </div>
              {notes.length > 0 ? (
                <div className="grid content-start gap-3">
                  {notes.map((o) => (
                    <MarginNote key={o.id} o={o} />
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {claims.length === 0 ? <p className="px-6 py-4 text-graphite">No claims passed evidence gates.</p> : null}
      {caseFile.brief.droppedClaims.length > 0 ? (
        <details className="border-t border-rule px-6 py-3 text-small">
          <summary className="cursor-pointer text-chassis">Removed by evidence checks ({caseFile.brief.droppedClaims.length})</summary>
          <ul className="mt-2 grid gap-2">
            {caseFile.brief.droppedClaims.map((d, i) => (
              <li key={i}>
                <p className="text-graphite line-through decoration-rule">{d.text}</p>
                <p className="text-graphite">Removed: {d.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </CaseSection>
  );
}
