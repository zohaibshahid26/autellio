"use client";

import { useEffect, useRef, useState } from "react";
import type { ActorLabel } from "@/lib/client/runView";

const ORDER: ActorLabel[] = ["Investigator", "Reader", "Code", "Skeptic"];
const ROLE: Record<ActorLabel, string> = {
  Investigator: "Plans and decides",
  Reader: "Reads complaints",
  Code: "Counts and checks",
  Skeptic: "Second opinion",
};
const RULE: Record<ActorLabel, string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };

/**
 * The agents as four stations (DESIGN §6.20): who is working now, who has finished and how much each
 * said, and a short "handoff" note when work passes from one to another. Used live during a run and in
 * the landing-page demo. Status is always a word, never color alone.
 */
export function AgentStage({ working, counts, finished, compact = false }: { working: ActorLabel | null; counts: Record<ActorLabel, number>; finished: boolean; compact?: boolean }) {
  const prev = useRef<ActorLabel | null>(null);
  const [handoff, setHandoff] = useState<{ from: ActorLabel; to: ActorLabel; key: number } | null>(null);

  useEffect(() => {
    const from = prev.current;
    prev.current = working;
    if (!from || !working || from === working) return;
    const t1 = window.setTimeout(() => setHandoff({ from, to: working, key: Date.now() }), 0);
    const t2 = window.setTimeout(() => setHandoff(null), 1800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [working]);

  return (
    <div>
      <ol className={`grid grid-cols-2 gap-2 ${compact ? "" : "sm:grid-cols-4"}`} aria-label="The agents">
        {ORDER.map((a) => {
          const active = !finished && working === a;
          const done = counts[a] > 0 && !active;
          return (
            <li
              key={a}
              aria-current={active ? "step" : undefined}
              className={`relative rounded-[4px] border border-l-[3px] px-3 py-2 transition-colors duration-150 ${RULE[a]} ${
                active ? "border-y-ink border-r-ink bg-sheet shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-chassis)_18%,transparent)]" : "border-y-rule border-r-rule bg-sheet/70"
              }`}
            >
              <p className="flex items-center justify-between gap-2">
                <span className="font-medium">{a}</span>
                {active ? <span aria-hidden="true" className="anim-typing size-2 rounded-full bg-chassis" /> : null}
              </p>
              {!compact ? <p className="text-small text-graphite">{ROLE[a]}</p> : null}
              <p className={`text-small ${active ? "font-medium text-chassis" : "text-graphite"}`}>
                {active ? "Working" : done ? `Done, ${counts[a]} ${counts[a] === 1 ? "note" : "notes"}` : finished ? "No notes" : "Waiting"}
              </p>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 h-5 text-small text-graphite" aria-live="polite">
        {handoff ? (
          <span key={handoff.key} className="anim-value">
            Handoff: {handoff.from} to {handoff.to}
          </span>
        ) : null}
      </p>
    </div>
  );
}
