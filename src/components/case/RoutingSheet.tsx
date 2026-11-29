"use client";

import { useState } from "react";
import { GATE_NAMES, TOOL_NAMES, progressOf, type RunView, type StepView, type TraceLine } from "@/lib/client/runView";
import { BudgetMeter } from "./BudgetMeter";

const GLYPH: Record<StepView["status"], string> = { pending: "·", running: "●", done: "✓", skipped: "–", failed: "✕" };
const ACTOR_RULE: Record<StepView["actor"], string> = {
  Code: "border-l-transparent",
  Investigator: "border-l-ink",
  Reader: "border-l-graphite",
  Skeptic: "border-l-redpencil",
};

function argsText(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
    .join("; ");
}

function shortSummary(summary?: string): string {
  if (!summary) return "";
  try {
    const j = JSON.parse(summary.replace(/…"\[truncated[^\]]*\]"$/, ""));
    if (j.error) return `${j.error.code}: ${j.error.message}`;
    if (Array.isArray(j.checks)) return j.checks.map((c: { check: string; flagged: boolean; label: string }) => `${c.check} ${c.flagged ? "▲" : "○"} ${c.label}`).join("; ");
    if (j.checkId) return `${j.checkId}: ${j.flagged ? "flagged" : "not flagged"}, ${j.matchesReported ? "matches the reported result" : "differs from the reported result"}`;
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
            <span className="code text-micro text-graphite">{line.tool}</span> {TOOL_NAMES[line.tool] ?? line.tool}
            {line.ok === false ? <span className="text-redpencil"> ✕</span> : null}
          </span>
          <span className="text-graphite">{argsText(line.args)}</span>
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
            Focus: {line.focus.toLowerCase().replace(/_/g, " ")}; complaints to read: {line.strategy.replace(/_/g, " ")}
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
          {line.severity === "high" ? "▲" : line.severity === "medium" ? "◆" : "○"} {line.id}, {line.severity}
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
          <span className="ml-2 text-micro text-graphite">{step.actor}</span>
          {step.reason && step.status !== "running" ? <span className="block text-small text-graphite">{step.reason}</span> : null}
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
    <aside aria-label="Investigation steps" className="hairline-shadow rounded-[4px] border border-rule bg-sheet xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:self-start xl:overflow-y-auto">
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
