"use client";

import { useRef, useState } from "react";
import type { ActorLabel } from "@/lib/client/runView";

export interface Stage {
  title: string;
  actor: ActorLabel;
  what: string;
  example: string[];
}

const RULE: Record<ActorLabel, string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };

/**
 * How an investigation runs, as a stepper you can click through (DESIGN §6.20). Stage titles come from
 * the run's own step list; each example is what actually happened at that stage in a recorded run.
 * Tabs follow the ARIA tabs pattern (arrow keys, Home, End).
 */
export function HowItWorks({ stages, caseLabel }: { stages: Stage[]; caseLabel: string }) {
  const [sel, setSel] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (n: number) => {
    const k = (n + stages.length) % stages.length;
    setSel(k);
    tabs.current[k]?.focus();
  };
  const s = stages[sel];

  return (
    <div className="panel overflow-hidden">
      <div
        role="tablist"
        aria-label="Stages of an investigation"
        className="grid grid-cols-2 border-b border-rule sm:grid-cols-4 lg:grid-cols-7"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(sel + 1);
          else if (e.key === "ArrowLeft") go(sel - 1);
          else if (e.key === "Home") go(0);
          else if (e.key === "End") go(stages.length - 1);
          else return;
          e.preventDefault();
        }}
      >
        {stages.map((st, i) => (
          <button
            key={st.title}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`stage-tab-${i}`}
            aria-selected={sel === i}
            aria-controls="stage-panel"
            tabIndex={sel === i ? 0 : -1}
            onClick={() => setSel(i)}
            className={`hit-control border-b-[3px] px-3 py-3 text-left transition-colors duration-100 ${
              sel === i ? "border-b-chassis bg-chassis-tint/60" : "border-b-transparent hover:bg-vellum"
            }`}
          >
            <span className="tnum block text-small text-graphite">
              {i + 1}. {st.actor}
            </span>
            <span className={`block text-small ${sel === i ? "font-medium text-ink" : "text-ink"}`}>{st.title}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id="stage-panel" aria-labelledby={`stage-tab-${sel}`} className="grid gap-6 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <p className={`border-l-[3px] pl-3 text-small text-graphite ${RULE[s.actor]}`}>{s.actor}</p>
          <h3 className="mt-2 font-display text-h2 tracking-[-0.01em]">{s.title}</h3>
          <p className="prose-measure mt-2">{s.what}</p>
        </div>
        <div className="rounded-[10px] border border-rule bg-vellum/50 p-4">
          <p className="text-small font-medium text-graphite">What happened in the {caseLabel} case</p>
          <ul className="mt-2 grid gap-2">
            {s.example.map((x, i) => (
              <li key={i} className="prose-measure">
                {x}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-rule px-6 py-3 text-small">
        <button type="button" onClick={() => setSel((sel - 1 + stages.length) % stages.length)} className="text-chassis underline-offset-2 hover:underline">
          Previous stage
        </button>
        <span className="tnum text-graphite">
          Stage {sel + 1} of {stages.length}
        </span>
        <button type="button" onClick={() => setSel((sel + 1) % stages.length)} className="text-chassis underline-offset-2 hover:underline">
          Next stage
        </button>
      </div>
    </div>
  );
}
