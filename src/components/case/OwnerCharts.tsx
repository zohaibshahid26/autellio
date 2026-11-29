"use client";

import { useState } from "react";
import { complaintsByPart, relatedCars } from "@/lib/client/plainAnswers";
import type { CaseFile } from "@/lib/events/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";

/**
 * Two small bar charts in plain words (DESIGN §6.18): what owners complain about on this car, and the
 * same part on the related cars the investigator compared. HTML bars with the count printed beside each,
 * so the numbers never depend on reading a bar length. All counts come from code.
 */
export function OwnerCharts({ caseFile }: { caseFile: CaseFile }) {
  const [showAll, setShowAll] = useState(false);
  const parts = complaintsByPart(caseFile);
  const cars = relatedCars(caseFile);
  const part = COMPONENT_GROUP_NAMES[caseFile.focusComponent].toLowerCase();
  const shown = showAll ? parts : parts.slice(0, 6);
  const maxPart = Math.max(1, ...parts.map((p) => p.count));
  const maxCar = Math.max(1, ...cars.map((c) => c.complaints));

  return (
    <section aria-labelledby="owners-heading" className="border-t border-rule px-6 py-6">
      <h2 id="owners-heading" className="font-display text-h2 tracking-[-0.01em]">
        What owners complain about
      </h2>
      <div className="mt-4 grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="text-small font-medium text-graphite">Complaints by part, this car</h3>
          <ul className="mt-3 grid gap-2">
            {shown.map((p) => (
              <li key={p.name} className="grid grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)] items-center gap-3 text-small">
                <span className={`truncate ${p.focus ? "font-medium text-ink" : "text-graphite"}`} title={p.name}>
                  {p.name}
                  {p.focus ? <span className="sr-only"> (the part this case is about)</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-3 rounded-r-[2px] ${p.focus ? "bg-ink" : "bg-rule"}`}
                    style={{ width: `${Math.max(2, (p.count / maxPart) * 100)}%` }}
                  />
                  <span className="tnum shrink-0">{p.count.toLocaleString("en-US")}</span>
                </span>
              </li>
            ))}
          </ul>
          {parts.length > 6 ? (
            <button type="button" onClick={() => setShowAll((x) => !x)} className="mt-2 text-small text-chassis underline-offset-2 hover:underline" aria-expanded={showAll}>
              {showAll ? "Show fewer parts" : `Show all ${parts.length} parts`}
            </button>
          ) : null}
          <p className="mt-2 text-small text-graphite">The dark bar is the part this case is about. One complaint can mention several parts.</p>
        </div>

        {cars.length > 1 ? (
          <div>
            <h3 className="text-small font-medium text-graphite">The {part} on related cars</h3>
            <ul className="mt-3 grid gap-2">
              {cars.map((c) => (
                <li key={c.vehicle} className="grid grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)] items-center gap-3 text-small">
                  <span className={`truncate ${c.base ? "font-medium text-ink" : "text-graphite"}`} title={c.vehicle}>
                    {c.vehicle}
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-3 rounded-r-[2px] ${c.base ? "bg-ink" : "bg-graphite/60"}`}
                      style={{ width: `${Math.max(2, (c.complaints / maxCar) * 100)}%` }}
                    />
                    <span className="tnum shrink-0">{c.complaints.toLocaleString("en-US")}</span>
                    <span className={`shrink-0 ${c.covered ? "text-graphite" : "font-medium text-amber-ink"}`}>{c.covered ? "recall" : "no recall"}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-small text-graphite">Cars the investigator chose to compare. &quot;No recall&quot; means no recall for this part on that car.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
