"use client";

import { useEffect, useRef, useState } from "react";
import { COPY } from "@/lib/config";
import type { LedgerSource } from "@/lib/events/types";
import { fmtDate, vehicleText } from "./format";

type Evidence =
  | { kind: "complaint"; odi: string; vehicle: { make: string; model: string; modelYear: number }; filedDate: string | null; incidentDate: string | null; crash: boolean; fire: boolean; injuries: number; deaths: number; excerpt: string }
  | { kind: "recall"; campaign: string; vehicle: { make: string; model: string; modelYear: number }; componentPath: string; reportReceivedDate: string | null; summary: string; remedy: string; overTheAirUpdate: boolean };

/** Side drawer with a redacted complaint excerpt or a recall (DESIGN §6.8). Traps focus; Esc closes. */
export function ExcerptDrawer({ presetId, source, onClose }: { presetId: string; source: LedgerSource | null; onClose: () => void }) {
  // Results are keyed by source, so a new source shows "Loading" without a synchronous reset.
  const [result, setResult] = useState<{ key: string; data?: Evidence; error?: string } | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement | null>(null);
  const key = source ? `${source.type}:${source.id}` : null;
  const current = result && result.key === key ? result : null;
  const data = current?.data ?? null;
  const error = current?.error ?? null;

  useEffect(() => {
    if (!source || !key) return;
    const ac = new AbortController();
    const q = source.type === "odi" ? `odi=${encodeURIComponent(source.id)}` : `campaign=${encodeURIComponent(source.id)}`;
    // presetId may already carry a query (a searched car: "live?year=…&make=…&model=…").
    fetch(`/api/evidence/${presetId}${presetId.includes("?") ? "&" : "?"}${q}`, { signal: ac.signal })
      .then(async (r) =>
        r.ok
          ? setResult({ key, data: (await r.json()) as Evidence })
          : setResult({ key, error: ((await r.json().catch(() => ({}))) as { message?: string }).message ?? "That record couldn't be loaded." }),
      )
      .catch(() => {
        if (!ac.signal.aborted) setResult({ key, error: "That record couldn't be loaded. Check the connection and try again." });
      });
    closeBtn.current?.focus();
    return () => ac.abort();
  }, [presetId, source, key]);

  useEffect(() => {
    if (!source) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
        if (f.length === 0) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [source, onClose]);

  if (!source) return null;
  const title = source.type === "odi" ? `Complaint ${source.id}` : `Recall ${source.id}`;
  return (
    <div className="anim-scrim fixed inset-0 z-40 flex justify-end bg-ink/20" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        className="anim-drawer hairline-shadow flex h-full w-full max-w-[420px] flex-col overflow-y-auto border-l border-rule bg-sheet p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="drawer-title" className="font-display text-h2">
            <span className="code text-h3">{title}</span>
          </h2>
          <button ref={closeBtn} type="button" onClick={onClose} className="btn btn-quiet btn-sm">
            Close
          </button>
        </div>
        {error ? <p className="mt-6 text-ink">{error}</p> : null}
        {!data && !error ? <p className="mt-6 text-graphite">Loading the record.</p> : null}
        {data?.kind === "complaint" ? (
          <div className="mt-5 grid gap-4">
            <p className="text-small text-graphite">
              {vehicleText(data.vehicle)}. Filed {fmtDate(data.filedDate)}
              {data.incidentDate ? `, incident ${fmtDate(data.incidentDate)}` : ""}.
            </p>
            <p className="flex flex-wrap gap-2 text-small">
              {data.crash ? <span className="rounded-[4px] border border-rule px-2">Crash reported</span> : null}
              {data.fire ? <span className="rounded-[4px] border border-rule px-2">Fire reported</span> : null}
              {data.injuries > 0 ? <span className="rounded-[4px] border border-rule px-2">{data.injuries} injur{data.injuries === 1 ? "y" : "ies"}</span> : null}
              {data.deaths > 0 ? <span className="rounded-[4px] border border-rule px-2">{data.deaths} death{data.deaths === 1 ? "" : "s"}</span> : null}
            </p>
            <blockquote className="border-l-2 border-rule pl-4 leading-7">{data.excerpt}</blockquote>
            <p className="text-small text-graphite">{COPY.REDACTED}</p>
          </div>
        ) : null}
        {data?.kind === "recall" ? (
          <div className="mt-5 grid gap-4">
            <p className="text-small text-graphite">
              {vehicleText(data.vehicle)}. Reported {fmtDate(data.reportReceivedDate)}.
            </p>
            <p className="code text-small">{data.componentPath}</p>
            <div>
              <h3 className="text-small font-medium">Summary</h3>
              <p className="mt-1">{data.summary}</p>
            </div>
            <div>
              <h3 className="text-small font-medium">Remedy{data.overTheAirUpdate ? " (over-the-air update)" : ""}</h3>
              <p className="mt-1">{data.remedy}</p>
            </div>
          </div>
        ) : null}
        <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer" className="mt-8 text-small text-chassis">
          Look up this vehicle at nhtsa.gov
        </a>
      </div>
    </div>
  );
}
