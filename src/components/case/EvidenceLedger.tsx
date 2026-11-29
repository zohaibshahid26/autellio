"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { COPY } from "@/lib/config";
import type { CaseFile, LedgerEntry, LedgerSource } from "@/lib/events/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { CaseSection } from "./CaseSection";
import { EvidenceChip } from "./EvidenceChip";
import { NhtsaText } from "../Term";
import { plainLabel, producedByLabel } from "@/lib/client/plainWords";

/** Ledger sections, in reading order, keyed by the module that produced the entry. */
const SECTIONS: { name: string; match: (p: string) => boolean }[] = [
  { name: "Overview counts", match: (p) => p.startsWith("defectMath.incidents") },
  { name: "Recall coverage", match: (p) => p.startsWith("defectMath.scope") },
  { name: "After the fix", match: (p) => p.startsWith("defectMath.postRemedy") },
  { name: "Signal shape", match: (p) => p.startsWith("defectMath.signalShape") },
  { name: "Verified owner quotes", match: (p) => p.startsWith("reader") },
];
const sectionOf = (e: LedgerEntry) => {
  const i = SECTIONS.findIndex((s) => s.match(e.producedBy));
  return i < 0 ? SECTIONS.length : i;
};

/** The evidence ledger (DESIGN §6.8). Highlighted rows come from a clicked claim or chip. */
export function EvidenceLedger({
  caseFile,
  highlight,
  focusToken,
  onSource,
  onClear,
}: {
  caseFile: CaseFile | null;
  highlight: string[];
  focusToken: number;
  onSource: (s: LedgerSource, el: HTMLElement) => void;
  onClear: () => void;
}) {
  const [scope, setScope] = useState<"focus" | "all">("focus");
  const firstRow = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    if (focusToken > 0 && firstRow.current) {
      firstRow.current.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      firstRow.current.focus({ preventScroll: true });
    }
  }, [focusToken]);

  const entries = caseFile?.ledger ?? [];
  const focusName = caseFile ? COMPONENT_GROUP_NAMES[caseFile.focusComponent].toLowerCase() : "";
  // "Focus component" hides overview counts for other component groups; everything a check produced stays.
  const otherGroup = (e: LedgerEntry) => e.producedBy.startsWith("defectMath.incidents") && !e.label.toLowerCase().startsWith(focusName);
  const hl = new Set(highlight);
  const inScope = scope === "all" ? entries : entries.filter((e) => !otherGroup(e));
  const shown = hl.size > 0 ? entries.filter((e) => hl.has(e.id)) : inScope;
  const firstMarkedId = shown.find((e) => hl.has(e.id))?.id;
  const groups = SECTIONS.map((s, i) => ({ name: s.name, rows: shown.filter((e) => sectionOf(e) === i) }))
    .concat([{ name: "Other", rows: shown.filter((e) => sectionOf(e) === SECTIONS.length) }])
    .filter((g) => g.rows.length > 0);

  const seg = (value: "focus" | "all", label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={scope === value}
      onClick={() => setScope(value)}
      className={`whitespace-nowrap px-2.5 py-1 text-small transition-colors duration-100 ${scope === value ? "bg-ink text-white" : "text-ink hover:bg-chassis-tint"}`}
    >
      {label}
    </button>
  );

  return (
    <CaseSection id="ledger" n={6} title="Sources">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 pb-4">
        <p className="prose-measure text-small text-graphite">{COPY.UNVERIFIED}</p>
        {hl.size > 0 ? (
          <p className="text-small text-graphite">
            Showing {shown.length} of {entries.length}.{" "}
            <button type="button" onClick={onClear} className="text-chassis underline-offset-2 hover:underline">
              Clear filter
            </button>
          </p>
        ) : entries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="tnum whitespace-nowrap text-small text-graphite">
              {shown.length} of {entries.length} entries
            </span>
            <div role="radiogroup" aria-label="Ledger entries to show" className="inline-flex overflow-hidden rounded-[8px] border border-rule">
              {seg("focus", "This part")}
              {seg("all", "Everything")}
            </div>
          </div>
        ) : null}
      </div>
      {entries.length === 0 ? (
        <p className="px-6 pb-6 text-small text-graphite">Evidence appears here as the code computes each check.</p>
      ) : (
        <div className="max-h-[640px] overflow-auto border-t border-rule">
          <table className="w-full min-w-[760px] table-fixed border-collapse text-left text-small">
            <colgroup>
              <col className="w-[84px]" />
              <col />
              <col className="w-[84px]" />
              <col className="w-[352px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-sheet">
              <tr className="border-b border-rule text-graphite">
                <th scope="col" className="px-6 py-2 font-medium">Id</th>
                <th scope="col" className="px-3 py-2 font-medium">What it measures</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Value</th>
                <th scope="col" className="px-3 py-2 pr-6 font-medium">Sources</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.name}>
                  <tr className="border-b border-rule bg-vellum/60">
                    <th scope="colgroup" colSpan={4} className="px-6 py-1.5 font-medium text-ink">
                      {g.name} <span className="tnum font-normal text-graphite">({g.rows.length})</span>
                    </th>
                  </tr>
                  {g.rows.map((e) => {
                    const marked = hl.has(e.id);
                    const ref = e.id === firstMarkedId ? firstRow : undefined;
                    return (
                      <tr
                        key={e.id}
                        ref={ref}
                        tabIndex={marked ? -1 : undefined}
                        className={`border-b border-rule/70 transition-colors duration-100 ${marked ? "bg-chassis-tint" : "hover:bg-vellum/50"}`}
                      >
                        <td className="code whitespace-nowrap px-6 py-2 align-top text-[13px]">{e.id}</td>
                        <td className="px-3 py-2 align-top">
                          <p><NhtsaText>{plainLabel(e.label)}</NhtsaText></p>
                          {e.kind === "quote" ? <p className="mt-0.5 italic">&ldquo;{String(e.value)}&rdquo;</p> : null}
                          <p className="mt-0.5 truncate text-small text-graphite" title={`Module: ${e.producedBy}`}>
                            {producedByLabel(e.producedBy)}
                          </p>
                        </td>
                        <td className="tnum px-3 py-2 text-right align-top font-medium">
                          {e.kind === "quote" ? <span className="font-normal text-graphite">Quote</span> : typeof e.value === "number" ? e.value.toLocaleString("en-US") : e.value}
                        </td>
                        <td className="px-3 py-2 pr-6 align-top">
                          <span className="flex flex-wrap items-center gap-1">
                            {e.sources.slice(0, 3).map((s) => (
                              <EvidenceChip
                                key={`${s.type}:${s.id}`}
                                label={s.id}
                                tone="graphite"
                                ariaLabel={s.type === "odi" ? `Read complaint ${s.id}` : `Read recall ${s.id}`}
                                onClick={(el) => onSource(s, el)}
                              />
                            ))}
                            {e.sources.length > 3 ? <span className="tnum whitespace-nowrap text-graphite">+{e.sources.length - 3} more</span> : null}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CaseSection>
  );
}
