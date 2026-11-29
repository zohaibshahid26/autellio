"use client";

import Link from "next/link";
import { useState } from "react";
import { COPY } from "@/lib/config";
import type { QuickReport } from "@/lib/client/quickCheck";
import type { ComponentGroup } from "@/lib/ingest/components";
import { Term } from "./Term";
import { TONE } from "./case/CaseSummary";
import { fmtDate } from "./case/format";
import { partSlug } from "@/lib/client/partSlug";

/**
 * The free, code-only quick check for one car (DESIGN §6.19). Pick a part; the three questions, the
 * related cars and the recalls follow it. No verdict here: the button runs the live agents on the chosen
 * part (/investigate/{car}/{part}), and a recorded case is linked when one exists for that part.
 */
export function QuickCheckView({
  report,
  carKey,
  agentsHref,
  defaultGroup,
  preset,
}: {
  report: QuickReport;
  /** The car's snapshot key, for the live investigation link. */
  carKey: string;
  /** Where "Run the agents" goes for a part; defaults to /investigate/{carKey}/{part}. */
  agentsHref?: (group: ComponentGroup) => string;
  defaultGroup: ComponentGroup | null;
  preset: { id: string; group: ComponentGroup; name: string } | null;
}) {
  const [group, setGroup] = useState<ComponentGroup | null>(defaultGroup ?? report.parts[0]?.group ?? null);
  const part = report.parts.find((p) => p.group === group) ?? null;
  const maxPart = Math.max(1, ...report.parts.map((p) => p.complaints));
  const maxCar = Math.max(1, ...(part?.related.map((r) => r.complaints) ?? [1]));
  const partName = part?.name.toLowerCase() ?? "";
  const incidents = part
    ? [
        [part.crash, "crash", "crashes"],
        [part.fire, "fire", "fires"],
        [part.injuries, "injury", "injuries"],
        [part.deaths, "death", "deaths"],
      ].filter(([n]) => (n as number) > 0)
    : [];

  if (report.parts.length === 0) {
    return <p className="px-6 py-6">There are no complaints about specific parts for this car in our data.</p>;
  }

  return (
    <article aria-label={`Quick check: ${report.vehicle}`} className="panel">
      <section aria-labelledby="part-heading" className="px-6 py-6">
        <h2 id="part-heading" className="font-display text-h2 tracking-[-0.01em]">
          Pick a part
        </h2>
        <p className="mt-1 text-graphite">
          Owners filed {report.totalComplaints.toLocaleString("en-US")} <Term term="complaint">complaints</Term> about this car. Choose the part you care about.
        </p>
        <div role="radiogroup" aria-label="Part of the car" className="mt-4 flex flex-wrap gap-2">
          {report.parts.map((p) => (
            <button
              key={p.group}
              type="button"
              role="radio"
              aria-checked={p.group === group}
              onClick={() => setGroup(p.group)}
              className={`hit-control rounded-[8px] border px-3 py-1.5 text-small transition-colors duration-100 ${
                p.group === group ? "border-ink bg-ink text-white" : "border-rule bg-sheet text-ink hover:bg-chassis-tint"
              }`}
            >
              {p.name} <span className="tnum opacity-80">{p.complaints}</span>
            </button>
          ))}
        </div>
      </section>

      {part ? (
        <>
          <section aria-labelledby="qc-questions" className="border-t border-rule px-6 py-6">
            <h2 id="qc-questions" className="font-display text-h2 tracking-[-0.01em]">
              The {partName}: three questions, answered
            </h2>
            <ol className="mt-4 divide-y divide-rule border-y border-rule">
              {part.answers.map((a, i) => (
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
            <p className="mt-3 text-small">{COPY.NO_RATES}</p>
            {incidents.length > 0 ? (
              <p className="mt-1 text-small text-graphite">
                In these complaints, owners reported{" "}
                {incidents.map(([n, one, many], i) => `${i > 0 ? (i === incidents.length - 1 ? " and " : ", ") : ""}${n} ${n === 1 ? one : many}`).join("")}.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="qc-verdict" className="border-t border-rule bg-vellum/50 px-6 py-6">
            <h2 id="qc-verdict" className="font-display text-h3 font-semibold">
              No verdict yet
            </h2>
            <p className="prose-measure mt-1">
              This quick check runs only the code. A verdict needs the agents: an investigator who decides what else to check, a reader who
              quotes owners word for word, and a <Term term="second opinion">second opinion</Term> that can only lower the result.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {part.group !== "OTHER" ? (
                <Link href={agentsHref ? agentsHref(part.group) : `/investigate/${carKey}/${partSlug(part.group)}`} className="btn btn-primary btn-lg">
                  Run the AI agents on the {partName}
                </Link>
              ) : null}
              {preset && preset.group === part.group ? (
                <Link href={`/case/${preset.id}?play=1`} className="btn btn-secondary btn-lg">
                  Watch the recorded investigation
                </Link>
              ) : null}
              <span className="text-small text-graphite">A live run takes about a minute.{preset && preset.group === part.group ? " The recorded one is free and instant." : ""}</span>
            </div>
          </section>

          <section aria-labelledby="qc-charts" className="border-t border-rule px-6 py-6">
            <h2 id="qc-charts" className="font-display text-h2 tracking-[-0.01em]">
              What owners complain about
            </h2>
            <div className="mt-4 grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="text-small font-medium text-graphite">Complaints by part. Select a bar to switch part.</h3>
                <ul className="mt-3 grid gap-1">
                  {report.parts.map((p) => (
                    <li key={p.group}>
                      <button
                        type="button"
                        onClick={() => setGroup(p.group)}
                        aria-pressed={p.group === group}
                        className="grid w-full grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)] items-center gap-3 rounded-[4px] px-1 py-0.5 text-left text-small transition-colors duration-100 hover:bg-vellum"
                      >
                        <span className={`truncate ${p.group === group ? "font-medium text-ink" : "text-graphite"}`}>{p.name}</span>
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true" className={`h-3 rounded-r-[2px] ${p.group === group ? "bg-ink" : "bg-rule"}`} style={{ width: `${Math.max(2, (p.complaints / maxPart) * 100)}%` }} />
                          <span className="tnum shrink-0">{p.complaints}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-small text-graphite">One complaint can mention several parts.</p>
              </div>
              {part.related.length > 1 ? (
                <div>
                  <h3 className="text-small font-medium text-graphite">The {partName} on related cars</h3>
                  <ul className="mt-3 grid gap-2">
                    {part.related.map((c) => (
                      <li key={c.vehicle} className="grid grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)] items-center gap-3 text-small">
                        <span className={`truncate ${c.base ? "font-medium text-ink" : "text-graphite"}`} title={c.vehicle}>
                          {c.vehicle}
                        </span>
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true" className={`h-3 rounded-r-[2px] ${c.base ? "bg-ink" : "bg-graphite/60"}`} style={{ width: `${Math.max(2, (c.complaints / maxCar) * 100)}%` }} />
                          <span className="tnum shrink-0">{c.complaints}</span>
                          <span className={`shrink-0 ${c.covered ? "text-graphite" : "font-medium text-amber-ink"}`}>{c.covered ? "recall" : "no recall"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-small text-graphite">Neighboring model years and sister cars we have data for.</p>
                </div>
              ) : null}
            </div>
          </section>

          <section aria-labelledby="qc-recalls" className="border-t border-rule px-6 py-6">
            <h2 id="qc-recalls" className="font-display text-h2 tracking-[-0.01em]">
              <Term term="recall">Recalls</Term> for the {partName}
            </h2>
            {part.recallList.length === 0 ? (
              <p className="mt-2 text-graphite">There is no recall for the {partName} on this car.</p>
            ) : (
              <ul className="mt-3 divide-y divide-rule border-y border-rule">
                {part.recallList.map((r) => (
                  <li key={r.campaign} className="grid gap-1 py-3 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-6">
                    <p className="text-small">
                      <span className="code text-[13px]">{r.campaign}</span>
                      <span className="block text-graphite">Reported {fmtDate(r.reported)}</span>
                    </p>
                    <p className="prose-measure text-small">{r.summary}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-small text-graphite">{COPY.UNVERIFIED}</p>
          </section>
        </>
      ) : null}
    </article>
  );
}
