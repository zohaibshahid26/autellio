"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { QuickCheckResult } from "@/lib/api/carSearch";
import { partSlug } from "@/lib/client/partSlug";
import { vehicleLabel } from "@/lib/defectMath/types";
import { QuickCheckView } from "./QuickCheckView";
import { NhtsaText, Term } from "./Term";

type State = { state: "loading" } | { state: "ready"; result: QuickCheckResult } | { state: "error"; message: string };

/** Query string that names a searched car, shared by /car and /car/investigate. */
export const carQuery = (v: { make: string; model: string; modelYear: number }) =>
  new URLSearchParams({ year: String(v.modelYear), make: v.make, model: v.model }).toString();

/**
 * The quick check of any searched car (DESIGN §6.27). Reads the car from the address, asks the server
 * for its code-only quick check (bundled data, or NHTSA fetched live), and shows the same view as a
 * bundled car. Every state says what is happening and what to do next.
 */
export function LiveQuickCheck() {
  const q = useSearchParams();
  const year = q.get("year") ?? "";
  const make = q.get("make") ?? "";
  const model = q.get("model") ?? "";
  const [s, setS] = useState<State>({ state: "loading" });

  useEffect(() => {
    const ac = new AbortController();
    const t = window.setTimeout(() => setS({ state: "loading" }), 0);
    fetch(`/api/quick-check?${new URLSearchParams({ year, make, model })}`, { signal: ac.signal })
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as QuickCheckResult & { message?: string };
        if (!r.ok) setS({ state: "error", message: body.message ?? "That car couldn't be checked right now." });
        else setS({ state: "ready", result: body });
      })
      .catch(() => !ac.signal.aborted && setS({ state: "error", message: "The check couldn't reach the server. Try again in a moment." }));
    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [year, make, model]);

  const label = s.state === "ready" ? vehicleLabel(s.result.vehicle) : `${year} ${make} ${model}`.trim();

  return (
    <>
      <div className="border-b border-rule bg-sheet">
        <div className="mx-auto max-w-[1280px] px-4 pb-5 pt-5 sm:px-8">
          <Link href="/check" className="text-small text-chassis underline-offset-2 hover:underline">
            Check another car
          </Link>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div className="min-w-0">
              <h1 className="font-display text-h1 tracking-[-0.01em] sm:text-[2.5rem] sm:leading-[2.75rem]">
                {label || "Car"}, <span className="text-graphite">quick check</span>
              </h1>
              <p className="prose-measure mt-1 text-h3 font-normal text-graphite">
                Free and instant: code answers the same three questions for every part of this car
                {s.state === "ready" && s.result.report.comparedWith.length
                  ? `, compared with ${s.result.report.comparedWith.length} related car${s.result.report.comparedWith.length === 1 ? "" : "s"}`
                  : ""}
                . No AI is used here.
              </p>
            </div>
            {s.state === "ready" ? (
              <p className="tnum text-small text-graphite">
                <NhtsaText>{s.result.source === "live" ? `Fetched live from NHTSA on ${s.result.dataSnapshotDate}` : `NHTSA data snapshot ${s.result.dataSnapshotDate}`}</NhtsaText>
              </p>
            ) : null}
          </div>
        </div>
      </div>
      <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-8">
        {s.state === "loading" ? (
          <div className="panel p-6" role="status">
            <p className="font-display text-h3 font-semibold">Getting {label}&apos;s complaints and recalls from <Term term="NHTSA">NHTSA</Term></p>
            <p className="mt-1 text-graphite">This takes a few seconds the first time, and the neighbouring model years come too, for comparison.</p>
            <div className="mt-4 h-1.5 w-full max-w-[420px] overflow-hidden rounded-[2px] bg-rule">
              <div className="anim-typing h-full w-1/3 bg-chassis" />
            </div>
          </div>
        ) : s.state === "error" ? (
          <div className="panel p-6" role="alert">
            <p className="font-display text-h3 font-semibold">{s.message}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/check" className="btn btn-primary">
                Pick another car
              </Link>
              <button type="button" onClick={() => window.location.reload()} className="btn btn-quiet">
                Try again
              </button>
            </div>
          </div>
        ) : (
          <QuickCheckView
            report={s.result.report}
            carKey=""
            defaultGroup={null}
            preset={null}
            agentsHref={(g) => `/car/investigate?${carQuery(s.result.vehicle)}&part=${partSlug(g)}`}
          />
        )}
      </main>
    </>
  );
}
