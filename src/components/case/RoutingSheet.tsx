"use client";

import { useState } from "react";
import { GATE_NAMES, TOOL_NAMES, progressOf, type RunView, type StepView, type TraceLine } from "@/lib/client/runView";
import { DOUBT } from "@/lib/client/plainAnswers";
import { ACTOR_NAME, plainReason } from "@/lib/client/plainWords";
import { BudgetMeter } from "./BudgetMeter";

const GLYPH: Record<StepView["status"], string> = { pending: "·", running: "●", done: "✓", skipped: "–", failed: "✕" };
const ACTOR_RULE: Record<StepView["actor"], string> = {
  Code: "border-l-transparent",
  Investigator: "border-l-ink",
  Reader: "border-l-graphite",
  Skeptic: "border-l-redpencil",
};

/** Plain names for the three checks, as the reader sees them elsewhere. */
const CHECK_WORD: Record<string, string> = { A: "Recall coverage", B: "After the fix", C: "Lasting or burst" };

const title = (w: string) => w.charAt(0) + w.slice(1).toLowerCase();
function carName(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "make" in v && "model" in v && "modelYear" in v) {
    const r = v as { make: string; model: string; modelYear: number };
    const model = /[0-9-]/.test(r.model) ? r.model : r.model.split(" ").map(title).join(" ");
    return `${r.modelYear} ${title(r.make)} ${model}`;
  }
  return null;
}

function shortSummary(summary?: string): string {
  if (!summary) return "";
  try {
    const j = JSON.parse(summary.replace(/…"\[truncated[^\]]*\]"$/, ""));
    if (j.error) return `${j.error.code}: ${j.error.message}`;
    if (Array.isArray(j.checks)) {
      const car = carName(j.vehicle);
      const parts = j.checks.map((c: { check: string; flagged: boolean; label: string }) => `${CHECK_WORD[c.check] ?? c.check} ${c.flagged ? "▲" : "○"} ${c.label}`);
      return (car ? `${car}: ` : "") + parts.join("; ");
    }
    if (j.checkId) return `${CHECK_WORD[String(j.checkId).charAt(0)] ?? "Check"}: ${j.flagged ? "flagged" : "not flagged"}, ${j.matchesReported ? "same result as reported" : "differs from the reported result"}`;
    if (Array.isArray(j.excerpts)) return `${j.excerpts.length} complaint excerpt${j.excerpts.length === 1 ? "" : "s"} read`;
    if (Array.isArray(j.entries)) return `${j.entries.length} evidence entr${j.entries.length === 1 ? "y" : "ies"} read`;
  } catch {
    /* fall through */
  }
  return summary.length > 140 ? `${summary.slice(0, 140)}…` : summary;
}

function Line({ line }: { line: TraceLine }) {
  switch (line.kind) {
    case "tool":
      return (
        <li className="grid gap-0.5">
          <span>
            {TOOL_NAMES[line.tool] ?? line.tool}
            {line.ok === false ? <span className="text-redpencil"> ✕</span> : null}
          </span>
          {line.summary ? <span className="text-graphite">{shortSummary(line.summary)}</span> : null}
        </li>
      );
    case "gateFail":
      return (
        <li>
          ✕ {GATE_NAMES[line.gate] ?? line.gate}: {line.subject}
          {line.reason ? <span className="text-graphite"> ({line.reason})</span> : null}
        </li>
      );
    case "plan":
      return (
        <li className="grid gap-1">
          <span>
            Focus: {line.focus.toLowerCase().replace(/_/g, " ")}. Complaints to read first: {line.strategy.replace(/_/g, " ")}
            {line.fallback ? " (code default plan)" : ""}
          </span>
          {line.hypotheses.map((h) => (
            <span key={h.id} className="text-graphite">
              {h.check}: {h.text}
            </span>
          ))}
        </li>
      );
    case "pivot":
      return (
        <li className="grid gap-1">
          {line.chosen.map((c) => (
            <span key={c.optionId}>
              <span className="font-medium">Chose {c.label}.</span> <span className="text-graphite">{c.why}</span>
            </span>
          ))}
          {line.declined.length ? <span className="text-graphite">Declined: {line.declined.map((d) => d.label).join(", ")}</span> : null}
        </li>
      );
    case "objection":
      return (
        <li className="text-redpencil">
          {(DOUBT[line.severity as keyof typeof DOUBT] ?? DOUBT.low).glyph} {(DOUBT[line.severity as keyof typeof DOUBT] ?? DOUBT.low).word}
        </li>
      );
    case "revision":
      return (
        <li>
          Revised once: {line.claimsBefore} claims became {line.claimsAfter}
          {line.addressed.length ? <span className="text-graphite"> (addressed {line.addressed.join(", ")})</span> : null}
        </li>
      );
    case "note":
      return <li className="text-graphite">{line.text}</li>;
  }
}

function TraceStep({ step, index, open, onToggle }: { step: StepView; index: number; open: boolean; onToggle: () => void }) {
  const hasDetail = step.lines.length > 0 || step.gatesPassed + step.gatesFailed > 0;
  const tone =
    step.status === "pending" ? "text-graphite" : step.status === "skipped" ? "bg-steel/60 text-ink" : "text-ink";
  return (
    <li className={`border-l-[3px] ${ACTOR_RULE[step.actor]} ${tone}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        disabled={!hasDetail && !step.reason}
        className="grid w-full grid-cols-[1.75rem_1fr_auto] items-baseline gap-2 px-3 py-1.5 text-left disabled:cursor-default"
      >
        <span className="tnum text-small text-graphite">{index + 1}</span>
        <span>
          <span className="text-body">{step.name}</span>
          <span className="ml-2 text-micro text-graphite">{ACTOR_NAME[step.actor]}</span>
          {step.reason && step.status !== "running" ? <span className="block text-small text-graphite">{plainReason(step.reason)}</span> : null}
        </span>
        <span aria-label={step.status === "running" ? "Running" : step.status} className={step.status === "running" ? "anim-running" : ""}>
          {step.status === "failed" ? <span className="text-redpencil">{GLYPH[step.status]}</span> : step.status === "done" ? <span className="text-pass">{GLYPH.done}</span> : GLYPH[step.status]}
        </span>
      </button>
      {open && hasDetail ? (
        <div className="px-3 pb-3 pl-[2.6rem] text-small">
          {step.gatesPassed + step.gatesFailed > 0 ? (
            <p className="mb-1 text-graphite">
              Evidence gates: {step.gatesPassed} passed, {step.gatesFailed} failed
            </p>
          ) : null}
          <ul className="grid gap-2">
            {step.lines.map((l, i) => (
              <Line key={i} line={l} />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

/** The 15-step trace (DESIGN §6.3) with the budget meter underneath. */
export function RoutingSheet({ view, recordedCostUsd }: { view: RunView; recordedCostUsd: number | null }) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [expandedList, setExpandedList] = useState(false);
  const progress = progressOf(view);
  return (
    <aside aria-label="Investigation steps" className="panel xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:self-start xl:overflow-y-auto">
      <div className="flex items-baseline justify-between border-b border-rule px-4 py-3">
        <h2 className="font-display text-h3">What the agents did</h2>
        <span className="tnum text-small text-graphite">
          {progress.done} of {progress.total}
        </span>
      </div>
      <p className="sr-only" aria-live="polite">
        {progress.currentName ? `Step: ${progress.currentName}` : view.phase === "done" ? "Investigation complete" : ""}
      </p>
      {/* Compact strip below the wide breakpoint (DESIGN §5 responsive rules). */}
      <button
        type="button"
        className="flex w-full items-center justify-between px-4 py-2 text-left text-small xl:hidden"
        aria-expanded={expandedList}
        onClick={() => setExpandedList((x) => !x)}
      >
        <span>
          Step {Math.min(progress.done + (progress.currentName ? 1 : 0), progress.total)} of {progress.total}
          {progress.currentName ? `: ${progress.currentName}` : view.phase === "done" ? ": done" : ""}
        </span>
        <span className="text-chassis">{expandedList ? "Hide steps" : "Show steps"}</span>
      </button>
      <ol className={`${expandedList ? "grid" : "hidden"} gap-0 py-2 xl:grid`}>
        {view.steps.map((s, i) => (
          <TraceStep
            key={s.state}
            step={s}
            index={i}
            open={opened[s.state] ?? s.state === view.current}
            onToggle={() => setOpened((o) => ({ ...o, [s.state]: !(o[s.state] ?? s.state === view.current) }))}
          />
        ))}
      </ol>
      <div className="px-4 pb-4">
        <BudgetMeter view={view} recordedCostUsd={recordedCostUsd} />
      </div>
    </aside>
  );
}
