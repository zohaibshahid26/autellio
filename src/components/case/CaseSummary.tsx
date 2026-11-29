"use client";

import { COPY } from "@/lib/config";
import { DOUBT, DOUBT_KIND, plainAnswers, type AnswerTone } from "@/lib/client/plainAnswers";
import type { CaseFile } from "@/lib/events/types";
import type { ReactNode } from "react";
import { Term } from "../Term";
import { OwnerCharts } from "./OwnerCharts";

export const TONE: Record<AnswerTone, { glyph: string; text: string }> = {
  concern: { glyph: "▲", text: "text-amber-ink" },
  ok: { glyph: "○", text: "text-ink" },
  unknown: { glyph: "–", text: "text-graphite" },
};

const ORDER = { high: 0, medium: 1, low: 2 } as const;

/**
 * The Summary view of a finished case (DESIGN §6.17): plain answers to the three questions, the second
 * opinion in a few lines, and a way into the sources. Everything links into the Full investigation view.
 */
export function CaseSummary({
  caseFile,
  onFull,
  onExport,
  exported,
  story,
}: {
  caseFile: CaseFile;
  onFull: (section: string) => void;
  onExport: () => void;
  exported: boolean;
  story?: ReactNode;
}) {
  const answers = plainAnswers(caseFile);
  const lowered = new Set(caseFile.verdict.downgradedBy);
  const doubts = [...caseFile.skeptic.objections].sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || Number(lowered.has(b.id)) - Number(lowered.has(a.id)));
  // One line per kind of doubt, so two doubts of the same kind never repeat the same plain sentence.
  const seen = new Set<string>();
  const top = doubts.filter((o) => (seen.has(o.kind) ? false : (seen.add(o.kind), true))).slice(0, 3);
  const loweredCount = caseFile.skeptic.objections.filter((o) => lowered.has(o.id)).length;
  const examined = caseFile.vehiclesExamined.length;

  const link = (section: string, label: string) => (
    <button type="button" onClick={() => onFull(section)} className="text-small text-chassis underline-offset-2 hover:underline">
      {label}
    </button>
  );

  return (
    <>
      <section aria-labelledby="questions-heading" className="border-t border-rule px-6 py-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="questions-heading" className="font-display text-h2 tracking-[-0.01em]">
            Three questions, answered
          </h2>
          {link("checks", "See the numbers")}
        </div>
        <ol className="mt-4 divide-y divide-rule border-y border-rule">
          {answers.map((a, i) => (
            <li key={a.check} className="grid gap-x-6 gap-y-1 py-4 md:grid-cols-[minmax(0,15rem)_minmax(0,10rem)_minmax(0,1fr)]">
              <p className="flex gap-3 font-medium">
                <span className="tnum text-graphite">{i + 1}</span>
                {a.question}
              </p>
              <p className={`pl-6 font-display text-h3 font-semibold md:pl-0 ${TONE[a.tone].text}`}>
                {TONE[a.tone].glyph} {a.answer}
              </p>
              <div className="pl-6 md:pl-0">
                <p>{a.sentence}</p>
                {a.check === "B" && a.tone !== "unknown" ? <p className="mt-1 text-small text-graphite">{COPY.REMEDY_PROXY}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <OwnerCharts caseFile={caseFile} />

      <section aria-labelledby="doubts-heading" className="border-t border-rule px-6 py-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="doubts-heading" className="font-display text-h2 tracking-[-0.01em]">
            The <Term term="second opinion">second opinion</Term>
          </h2>
          {doubts.length > 0 ? link("skeptic", `See all ${doubts.length}`) : null}
        </div>
        <p className="prose-measure mt-2 text-graphite">
          {!caseFile.skeptic.reviewed
            ? "The second opinion didn't complete, so the verdict was capped at Watch."
            : doubts.length === 0
              ? "A separate agent reviewed the findings and raised no doubts."
              : `A separate agent reviewed the findings without seeing how they were made. It raised ${doubts.length} doubt${doubts.length === 1 ? "" : "s"}${
                  loweredCount > 0 ? `, and ${loweredCount} of them lowered the verdict` : ""
                }. The most important:`}
        </p>
        {top.length > 0 ? (
          <ul className="mt-4 grid gap-3">
            {top.map((o) => (
              <li key={o.id} className={`border-l-2 pl-3 ${o.severity === "high" ? "border-telltale-red" : "border-redpencil/50"}`}>
                <p className="text-small font-medium text-redpencil">
                  {DOUBT[o.severity].glyph} {DOUBT[o.severity].word}
                  {lowered.has(o.id) ? <span className="font-normal text-ink">. Lowered the verdict</span> : null}
                </p>
                {DOUBT_KIND[o.kind] ? (
                  <>
                    <p className="prose-measure mt-0.5">{DOUBT_KIND[o.kind]}</p>
                    <details className="mt-1 text-small text-graphite">
                      <summary className="text-chassis">The agent&apos;s exact words</summary>
                      <p className="prose-measure mt-1">{o.text}</p>
                    </details>
                  </>
                ) : (
                  <p className="prose-measure mt-0.5">{o.text}</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {story}

      <section aria-labelledby="sources-heading" className="border-t border-rule px-6 py-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="sources-heading" className="font-display text-h2 tracking-[-0.01em]">
            Where this comes from
          </h2>
          {link("ledger", "See every source")}
        </div>
        <p className="prose-measure mt-2">
          Public <Term term="complaint">complaints</Term> and <Term term="recall">recalls</Term> from <Term term="NHTSA">NHTSA</Term> for{" "}
          {examined === 1 ? "this car" : `this car and ${examined - 1} related vehicle${examined === 2 ? "" : "s"}`}. Code computed every number; each finding links
          to the records behind it.
        </p>
        <p className="mt-2 text-small text-graphite">{COPY.UNVERIFIED}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onFull("verdict")}
            className="hit-control rounded-[6px] bg-chassis px-4 py-2 text-small font-medium text-white transition-colors duration-100 hover:bg-[color-mix(in_srgb,var(--color-chassis)_86%,black)]"
          >
            Open the full investigation
          </button>
          <button
            type="button"
            onClick={onExport}
            className="hit-control rounded-[6px] border border-chassis px-4 py-2 text-small font-medium text-chassis transition-colors duration-100 hover:bg-chassis-tint"
          >
            Download case file (JSON)
          </button>
          <span className="text-small text-graphite" aria-live="polite">
            {exported ? `Downloaded autellio-${caseFile.caseId}.json.` : ""}
          </span>
        </div>
      </section>
    </>
  );
}
