"use client";

import type { RunView } from "@/lib/client/runView";
import { fmtInt, fmtUsd } from "./format";

function Bar({ used, limit }: { used: number; limit: number }) {
  const share = limit > 0 ? Math.min(1, used / limit) : 0;
  return (
    <div className="h-1 w-full bg-steel" aria-hidden="true">
      <div className={`h-1 ${share >= 0.8 ? "bg-amber-ink" : "bg-ink"}`} style={{ width: `${share * 100}%` }} />
    </div>
  );
}

/** Calls, tokens, cost (DESIGN §6.9). Replay shows $0 with the recorded cost alongside. */
export function BudgetMeter({ view, recordedCostUsd }: { view: RunView; recordedCostUsd: number | null }) {
  const callsLimit = view.caps?.calls ?? 12;
  const tokensLimit = view.caps?.tokens ?? 80_000;
  const hit = new Set(view.budget.capsHit);
  const replay = view.mode === "replay";
  return (
    <section aria-label="Run limits" className="border-t border-rule pt-4">
      <dl className="grid gap-3 text-small">
        <div className="grid gap-1">
          <div className="flex justify-between">
            <dt className="text-graphite">AI calls</dt>
            <dd className="code">{hit.has("LLM_CALLS") ? "Limit reached" : `${view.budget.calls}/${callsLimit}`}</dd>
          </div>
          <Bar used={view.budget.calls} limit={callsLimit} />
        </div>
        <div className="grid gap-1">
          <div className="flex justify-between">
            <dt className="text-graphite">AI tokens</dt>
            <dd className="code">{hit.has("RUN_TOKENS") ? `${fmtInt(view.budget.tokens)}/${fmtInt(tokensLimit)}, limit reached` : `${fmtInt(view.budget.tokens)}/${fmtInt(tokensLimit)}`}</dd>
          </div>
          <Bar used={view.budget.tokens} limit={tokensLimit} />
        </div>
        <div className="flex justify-between">
          <dt className="text-graphite">Cost</dt>
          <dd className="code">{replay ? `$0.00 (recorded run: ${fmtUsd(recordedCostUsd)})` : fmtUsd(view.budget.costEstimateUsd)}</dd>
        </div>
      </dl>
    </section>
  );
}
