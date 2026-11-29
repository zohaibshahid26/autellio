"use client";

import { useState } from "react";
import type { CaseFile } from "@/lib/events/types";
import { CaseSection } from "./CaseSection";
import { fmtDate, fmtMonth, sameVehicle } from "./format";

interface Bucket {
  month: string;
  count: number;
}

function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number);
  const [ly, lm] = last.split("-").map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** Monthly complaints for the focus component, with recall and remedy markers (DESIGN §6.6). Hand-built SVG. */
export function Timeline({ caseFile }: { caseFile: CaseFile | null }) {
  const [asTable, setAsTable] = useState(false);
  const base = caseFile?.vehicle;
  const c = base ? [...(caseFile?.checks ?? [])].reverse().find((x) => x.check === "C" && sameVehicle(x.vehicle, base)) : undefined;
  const b = base ? [...(caseFile?.checks ?? [])].reverse().find((x) => x.check === "B" && sameVehicle(x.vehicle, base)) : undefined;
  const buckets = (c?.detail.buckets as Bucket[] | undefined) ?? [];

  if (!caseFile) return null;
  if (buckets.length === 0) {
    return (
      <CaseSection id="timeline" n={4} title="Complaints over time">
        <p className="px-6 pb-6 text-small text-graphite">No dated complaints for this component on the base vehicle.</p>
      </CaseSection>
    );
  }

  const months = monthRange(buckets[0].month, buckets[buckets.length - 1].month);
  const counts = new Map(buckets.map((x) => [x.month, x.count]));
  const max = Math.max(...buckets.map((x) => x.count), 1);
  const W = 900;
  const H = 214;
  const pad = { l: 34, r: 8, t: 46, b: 28 };
  const bw = (W - pad.l - pad.r) / months.length;
  const xOfDate = (iso: string) => {
    const i = months.indexOf(iso.slice(0, 7));
    if (i < 0) return null;
    const day = Number(iso.slice(8, 10));
    return pad.l + bw * i + (bw * (day - 1)) / 31;
  };
  const yOf = (n: number) => H - pad.b - ((H - pad.t - pad.b) * n) / max;
  const rows = (b?.detail.rows as { campaign: string; reportReceivedDate: string; remedyAvailableDate: string }[] | undefined) ?? [];
  const windowStart = c?.detail.busiestWindowStart as string | undefined;
  const ws = windowStart ? xOfDate(windowStart) : null;
  const years = months.filter((m) => m.endsWith("-01") || m === months[0]);
  // Top labels (recall campaigns and the busiest window) step down a row when they would collide.
  const labels: { key: string; x: number; text: string; kind: "recall" | "window" }[] = [];
  for (const r of rows) {
    const x = xOfDate(r.reportReceivedDate);
    if (x !== null) labels.push({ key: r.campaign, x, text: r.campaign, kind: "recall" });
  }
  if (ws !== null) labels.push({ key: "window", x: ws, text: "Busiest 6 weeks", kind: "window" });
  labels.sort((a, b) => a.x - b.x);
  const rowEnd = [-Infinity, -Infinity, -Infinity];
  const placed = labels.map((l) => {
    const width = l.text.length * 6.4 + 8;
    let row = rowEnd.findIndex((end) => l.x >= end);
    if (row < 0) row = rowEnd.indexOf(Math.min(...rowEnd));
    rowEnd[row] = l.x + width;
    return { ...l, y: 12 + row * 12 };
  });

  return (
    <CaseSection
      id="timeline"
      n={4}
      title="Complaints over time"
      meta={
        <button type="button" className="text-chassis underline-offset-2 hover:underline" onClick={() => setAsTable((x) => !x)} aria-pressed={asTable}>
          {asTable ? "Show as chart" : "Show as table"}
        </button>
      }
    >
      <div className="px-6 pb-6">
      <p className="text-small text-graphite">Monthly complaints about this component for the base vehicle, by filing date.</p>
      {asTable ? (
        <div className="mt-3 max-h-72 overflow-auto">
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-rule text-graphite">
                <th scope="col" className="py-1 text-left font-medium">Month</th>
                <th scope="col" className="py-1 text-right font-medium">Complaints</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m} className="border-b border-rule/60">
                  <th scope="row" className="py-1 text-left font-normal">{fmtMonth(m)}</th>
                  <td className="tnum py-1 text-right">{counts.get(m) ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block h-auto w-full" role="img" aria-label={`Monthly complaints from ${fmtMonth(months[0])} to ${fmtMonth(months[months.length - 1])}, peaking at ${max} in one month.`}>
          {ws !== null ? (
            <g>
              <rect x={ws} y={pad.t} width={Math.max(bw * 1.4, 6)} height={H - pad.t - pad.b} fill="var(--color-telltale-amber)" opacity="0.2" />
            </g>
          ) : null}
          {[0, Math.ceil(max / 2), max].map((n) => (
            <g key={n}>
              <line x1={pad.l} x2={W - pad.r} y1={yOf(n)} y2={yOf(n)} stroke="var(--color-rule)" strokeWidth="0.75" />
              <text x={pad.l - 6} y={yOf(n) + 4} textAnchor="end" fontSize="11" className="fill-graphite" style={{ fontVariantNumeric: "tabular-nums" }}>{n}</text>
            </g>
          ))}
          {months.map((m, i) => {
            const n = counts.get(m) ?? 0;
            return (
              <rect key={m} x={pad.l + bw * i + 1} y={yOf(n)} width={Math.max(bw - 2, 1)} height={H - pad.b - yOf(n)} fill="var(--color-ink)" opacity="0.7">
                <title>{`${fmtMonth(m)}: ${n} complaint${n === 1 ? "" : "s"}`}</title>
              </rect>
            );
          })}
          {rows.map((r) => {
            const x1 = xOfDate(r.reportReceivedDate);
            const x2 = xOfDate(r.remedyAvailableDate);
            return (
              <g key={r.campaign}>
                {x1 !== null ? (
                  <g>
                    <line x1={x1} x2={x1} y1={placed.find((l) => l.key === r.campaign)!.y + 3} y2={H - pad.b} stroke="var(--color-ink)" strokeWidth="1" />
                    <title>{`Recall ${r.campaign} reported ${fmtDate(r.reportReceivedDate)}`}</title>
                  </g>
                ) : null}
                {x2 !== null ? (
                  <line x1={x2} x2={x2} y1={pad.t} y2={H - pad.b} stroke="var(--color-graphite)" strokeWidth="1" strokeDasharray="3 3">
                    <title>{`Estimated remedy date for ${r.campaign}: ${fmtDate(r.remedyAvailableDate)}`}</title>
                  </line>
                ) : null}
              </g>
            );
          })}
          {placed.map((l) => (
            <text key={l.key} x={l.x + 3} y={l.y} fontSize={l.kind === "recall" ? 10 : 11} className={l.kind === "recall" ? "fill-ink" : "fill-amber-ink"} fontFamily={l.kind === "recall" ? "var(--font-mono)" : undefined}>
              {l.text}
            </text>
          ))}
          {years.map((m) => (
            <text key={m} x={pad.l + bw * months.indexOf(m)} y={H - 8} fontSize="11" className="fill-graphite">
              {m.slice(0, 4)}
            </text>
          ))}
          <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--color-graphite)" strokeWidth="1" />
        </svg>
      )}
      <p className="mt-2 text-small text-graphite">Solid lines: recall report dates. Dashed lines: estimated remedy dates (report + 60 days).</p>
      </div>
    </CaseSection>
  );
}
