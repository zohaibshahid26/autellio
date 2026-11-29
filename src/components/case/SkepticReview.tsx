"use client";

import { DOUBT } from "@/lib/client/plainAnswers";
import type { CaseFile, Objection } from "@/lib/events/types";
import { CaseSection } from "./CaseSection";

const ORDER: Record<Objection["severity"], number> = { high: 0, medium: 1, low: 2 };
export const SEVERITY_GLYPH: Record<Objection["severity"], string> = { high: DOUBT.high.glyph, medium: DOUBT.medium.glyph, low: DOUBT.low.glyph };
export const SEVERITY_WORD: Record<Objection["severity"], string> = { high: DOUBT.high.word, medium: DOUBT.medium.word, low: DOUBT.low.word };

/** What an objection points at, in plain words: current claims by number, draft claims by id, checks by letter. */
export function targetText(o: Objection, claimNumber: Map<string, number>, revised: boolean): string | null {
  const current = o.targets.filter((t) => claimNumber.has(t)).map((t) => claimNumber.get(t)!);
  const checks = [...new Set(o.targets.filter((t) => /^[ABC](:|$)/.test(t)).map((t) => t[0]))];
  const draft = o.targets.filter((t) => !claimNumber.has(t) && !/^[ABC](:|$)/.test(t));
  const parts: string[] = [];
  if (current.length) parts.push(`claim${current.length > 1 ? "s" : ""} ${current.join(", ")}`);
  if (draft.length) parts.push(`${revised ? "draft " : ""}claim${draft.length > 1 ? "s" : ""} ${draft.join(", ")}`);
  if (checks.length) parts.push(`check${checks.length > 1 ? "s" : ""} ${checks.join(", ")}`);
  return parts.length ? `On ${parts.join("; ")}` : null;
}

/**
 * The Skeptic's objections as their own sheet, right under the verdict (DESIGN §6.7, revised in the
 * pre-Phase-6 polish): ordered by severity, each with what it targeted, whether it was resolved, and
 * whether it lowered the verdict. Red is reserved for high severity.
 */
export function SkepticReview({ caseFile }: { caseFile: CaseFile | null }) {
  if (!caseFile) return null;
  const { objections, reviewed } = caseFile.skeptic;
  const lowered = new Set(caseFile.verdict.downgradedBy);
  const claimNumber = new Map(caseFile.brief.claims.map((c, i) => [c.id, i + 1]));
  const sorted = [...objections].sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || a.id.localeCompare(b.id, "en", { numeric: true }));
  const counts = (["high", "medium", "low"] as const).map((s) => [s, objections.filter((o) => o.severity === s).length] as const).filter(([, n]) => n > 0);
  const loweredCount = objections.filter((o) => lowered.has(o.id)).length;

  return (
    <CaseSection
      id="skeptic"
      n={2}
      title="Second opinion"
      meta={
        <p>
          {!reviewed
            ? "The second opinion didn't complete, so the verdict is capped."
            : objections.length === 0
              ? "No doubts raised."
              : `${objections.length} doubt${objections.length === 1 ? "" : "s"} raised (${counts.map(([s, n]) => `${n} ${({ high: "serious", medium: "moderate", low: "minor" } as const)[s]}`).join(", ")}). ${
                  loweredCount > 0 ? `${loweredCount} lowered the verdict.` : "None lowered the verdict."
                }`}
        </p>
      }
    >
      {sorted.length > 0 ? (
        <ol className="grid border-t border-rule md:grid-cols-2">
          {sorted.map((o, i) => {
            const target = targetText(o, claimNumber, caseFile.brief.revised);
            return (
              <li
                key={o.id}
                className={`border-rule px-6 py-4 ${i > 0 ? "border-t" : ""} ${i === 1 ? "md:border-t-0" : ""} ${i % 2 === 1 ? "md:border-l" : ""}`}
              >
                <div className={`border-l-2 pl-3 ${o.severity === "high" ? "border-telltale-red" : "border-redpencil/50"}`}>
                  <p className="flex flex-wrap items-baseline gap-x-2 text-small">
                    <span className="font-medium text-redpencil">
                      {SEVERITY_GLYPH[o.severity]} {SEVERITY_WORD[o.severity]}
                    </span>
                    <span className="code text-[13px] text-graphite">{o.id}</span>
                    {lowered.has(o.id) ? <span className="text-ink">Lowered the verdict</span> : null}
                  </p>
                  <p className="mt-1 text-small leading-[21px] text-ink">{o.text}</p>
                  <p className="mt-1.5 text-small text-graphite">
                    {target ? `${target}. ` : ""}
                    {o.resolved ? "✓ Resolved after revision" : "Unresolved"}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
    </CaseSection>
  );
}
