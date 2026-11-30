"use client";

import Link from "next/link";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { COPY } from "@/lib/config";
import { ApiError, streamEvents } from "@/lib/client/stream";
import { conversation, handoffOf, initialRunView, keyMoments, progressOf, reduceRun, stopRun, type ChatMessage, type Moment, type RunView } from "@/lib/client/runView";
import { ConversationFeed } from "./ConversationFeed";
import { ACTOR_NAME } from "@/lib/client/plainWords";
import { OrchestrationMap } from "../OrchestrationMap";
import type { AutellioEvent, CaseFile, LedgerSource } from "@/lib/events/types";
import { VerdictChip } from "../VerdictChip";
import { Term } from "../Term";
import { VerdictTag, verdictSubLabel } from "../VerdictTag";
import { CASE_SECTIONS } from "./CaseSection";
import { CheckPanels } from "./CheckPanels";
import { CaseSummary, TONE } from "./CaseSummary";
import { QUESTIONS, plainAnswers } from "@/lib/client/plainAnswers";
import { ClaimsWithMargin } from "./ClaimsWithMargin";
import { ErrorCard } from "./ErrorCard";
import { EvidenceLedger } from "./EvidenceLedger";
import { ExcerptDrawer } from "./ExcerptDrawer";
import { ModeSwitch, type Mode } from "./ModeSwitch";
import { RoutingSheet } from "./RoutingSheet";
import { SkepticReview } from "./SkepticReview";
import { Timeline } from "./Timeline";

type Action = { type: "event"; e: AutellioEvent } | { type: "reset" } | { type: "stop" };
function reducer(state: RunView, a: Action): RunView {
  if (a.type === "reset") return initialRunView();
  if (a.type === "stop") return stopRun(state);
  return reduceRun(state, a.e);
}

export interface CaseWorkspaceProps {
  presetId: string;
  vehicle: string;
  group: string;
  /** The plain question this case was chosen to answer. */
  question: string;
  dataSnapshotDate: string;
  recordedAt: string | null;
  recordedCostUsd: number | null;
  /** False for a car with no recorded run: the page is live-only. */
  recorded?: boolean;
  /** Body for POST /api/investigate; defaults to this case's preset. */
  liveBody?: Record<string, unknown>;
  /** Case id or car key the evidence drawer looks records up by; defaults to presetId. */
  evidenceKey?: string;
  back?: { href: string; label: string };
}

const fmtRecorded = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

/** One-line findings under the verdict; each links to the section that explains it. */
function Findings({ caseFile }: { caseFile: CaseFile }) {
  const lowered = new Set(caseFile.verdict.downgradedBy);
  const objections = caseFile.skeptic.objections;
  const loweredCount = objections.filter((o) => lowered.has(o.id)).length;
  const cells = plainAnswers(caseFile).map((a) => ({ key: a.check, href: "#checks", name: a.question, tone: a.tone, status: a.answer }));
  return (
    <div className="grid grid-cols-2 border-t border-rule lg:grid-cols-4">
      {cells.map((c, i) => (
        <a
          key={c.key}
          href={c.href}
          className={`group block border-rule px-6 py-3 transition-colors duration-100 hover:bg-vellum/60 ${i % 2 === 1 ? "border-l" : ""} ${i >= 2 ? "border-t lg:border-t-0" : ""} lg:border-l lg:first:border-l-0`}
        >
          <span className="block text-small text-graphite">{c.name}</span>
          <span className={`mt-0.5 block font-medium ${TONE[c.tone].text}`}>
            {TONE[c.tone].glyph} {c.status}
          </span>
        </a>
      ))}
      <a href="#skeptic" className="group block border-l border-t border-rule px-6 py-3 transition-colors duration-100 hover:bg-vellum/60 lg:border-t-0">
        <span className="block text-small text-graphite">Second opinion</span>
        <span className="mt-0.5 block font-medium text-redpencil">
          {caseFile.skeptic.reviewed ? `${objections.length} doubt${objections.length === 1 ? "" : "s"} raised` : "Not completed"}
        </span>
        <span className="block truncate text-small text-graphite group-hover:text-ink">
          {caseFile.skeptic.reviewed ? (loweredCount > 0 ? `${loweredCount} lowered the verdict` : "None lowered the verdict") : "Verdict capped"}
        </span>
      </a>
    </div>
  );
}

const ACTOR_RULE: Record<Moment["actor"], string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };

/** The run's story in a few plain lines, built from the folded events (no model text). */
function KeyMoments({ moments, live }: { moments: Moment[]; live: boolean }) {
  if (moments.length === 0) return null;
  return (
    <div className="border-t border-rule px-6 py-5">
      <h3 className="text-small font-medium text-graphite">{live ? "So far" : "How this verdict was reached"}</h3>
      <ol className="mt-3 grid gap-3" aria-live={live ? "polite" : undefined}>
        {moments.map((m, i) => (
          <li key={m.key} className="anim-value grid grid-cols-[1.25rem_minmax(0,1fr)] items-baseline gap-x-3 sm:grid-cols-[1.25rem_7.5rem_minmax(0,1fr)]">
            <span className="tnum text-small text-graphite">{i + 1}</span>
            <span className={`border-l-[3px] pl-2 text-small text-graphite ${ACTOR_RULE[m.actor]}`}>{ACTOR_NAME[m.actor]}</span>
            <span className="col-start-2 sm:col-start-auto">{m.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The finished run's agent conversation, folded away by default under the short story. */
function AgentConversation({ messages }: { messages: ChatMessage[] }) {
  const [open, setOpen] = useState(false);
  if (messages.length === 0) return null;
  // The feed renders only while open: a closed <details> still lays out its content, and some browsers
  // count that height toward the page's scroll area, leaving blank space under the footer.
  return (
    <details className="border-t border-rule px-6 py-4" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="font-medium text-chassis">Read the agents&apos; conversation ({messages.length} messages)</summary>
      {open ? (
        <div className="mt-4">
          <ConversationFeed messages={messages} live={false} working={null} />
        </div>
      ) : null}
    </details>
  );
}

/** Sticky index of the case file's sections, with the section in view marked (scrollspy). */
function SectionIndex({ active }: { active: string }) {
  return (
    <nav aria-label="Case file sections" className="sticky top-0 z-20 border-b border-rule bg-sheet">
      <ol className="flex gap-1 overflow-x-auto px-4 py-2 text-small">
        {CASE_SECTIONS.map((s, i) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "location" : undefined}
              className={`hit-control inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 transition-colors duration-100 ${
                active === s.id ? "bg-ink text-white" : "text-graphite hover:bg-vellum hover:text-ink"
              }`}
            >
              <span className="tnum">{i + 1}</span> {s.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function CaseWorkspace({ presetId, vehicle, group, question, dataSnapshotDate, recordedAt, recordedCostUsd, recorded = true, liveBody, evidenceKey, back }: CaseWorkspaceProps) {
  const [view, dispatch] = useReducer(reducer, undefined, initialRunView);
  const [mode, setMode] = useState<Mode>(recorded ? "replay" : "live");
  const liveJson = JSON.stringify(liveBody ?? { presetId, mode: "live" });
  const [speed, setSpeed] = useState(2);
  const [liveEnabled, setLiveEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string[]>([]);
  const [focusToken, setFocusToken] = useState(0);
  const [drawer, setDrawer] = useState<LedgerSource | null>(null);
  const [active, setActive] = useState<string>("verdict");
  const [exported, setExported] = useState(false);
  // Summary (plain answers) is the default; Full investigation shows every section and source.
  const [layout, setLayout] = useState<"summary" | "full">("summary");
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  // Elapsed time while a run is playing, for the live header.
  const [elapsed, setElapsed] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const running = view.phase === "running";
  const cf = view.caseFile;

  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/health", { signal: ac.signal })
      .then((r) => r.json())
      .then((h: { liveEnabled?: boolean }) => {
        setLiveEnabled(h.liveEnabled === true);
        // A link may ask for live mode; when live runs are off, fall back to the recorded run.
        if (h.liveEnabled !== true && recorded) setMode("replay");
      })
      .catch(() => !ac.signal.aborted && setLiveEnabled(false));
    return () => ac.abort();
  }, [recorded]);
  useEffect(() => () => abort.current?.abort(), []);

  // "Watch an investigation" on the landing page links here with ?play=1: start the replay once.
  const autoplayed = useRef(false);

  // Scrollspy for the section index: the last section whose top has passed the upper third of the screen.
  useEffect(() => {
    if (!scrollTo || layout !== "full") return;
    document.getElementById(scrollTo)?.scrollIntoView({ block: "start" });
    const t = window.setTimeout(() => setScrollTo(null), 0);
    return () => window.clearTimeout(t);
  }, [scrollTo, layout]);

  useEffect(() => {
    if (!cf || layout !== "full") return;
    const onScroll = () => {
      const line = window.innerHeight / 3;
      let current: string = CASE_SECTIONS[0].id;
      for (const s of CASE_SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= line) current = s.id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [cf, layout]);

  useEffect(() => {
    if (view.phase !== "running") return;
    const started = Date.now();
    const reset = window.setTimeout(() => setElapsed(0), 0);
    const tick = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => {
      window.clearTimeout(reset);
      window.clearInterval(tick);
    };
  }, [view.phase]);

  const openFull = (section: string) => {
    setLayout("full");
    setScrollTo(section);
  };

  const start = useCallback(
    (which: Mode) => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      dispatch({ type: "reset" });
      setUiError(null);
      setHighlight([]);
      setExported(false);
      const url = which === "replay" ? `/api/replay/${presetId}?speed=${speed}` : "/api/investigate";
      const init: RequestInit =
        which === "replay"
          ? { method: "GET" }
          : {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: liveJson,
            };
      setBusy(false);
      streamEvents(url, init, (e) => dispatch({ type: "event", e }), ac.signal).catch((err: unknown) => {
        if (ac.signal.aborted) return;
        if (err instanceof ApiError) {
          if (err.code === "RATE_LIMITED") {
            setBusy(true);
            dispatch({ type: "stop" });
            return;
          }
          if (err.code === "LIVE_DISABLED") {
            setLiveEnabled(false);
            if (recorded) setMode("replay");
          }
          const fallback = recorded ? " Play the recorded investigation instead." : " Try again in a moment, or watch one of the recorded cases.";
          setUiError(err.code === "NETWORK" ? `${err.message}${fallback}` : err.message);
        } else setUiError(`The investigation stopped unexpectedly.${recorded ? " Play the recorded investigation instead." : " Try again in a moment."}`);
        dispatch({ type: "stop" });
      });
    },
    [presetId, speed, liveJson, recorded],
  );

  // "?mode=live" (from the landing page's live tile) opens with Live selected; the visitor still presses Run.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") !== "live") return;
    const t = window.setTimeout(() => setMode("live"), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (autoplayed.current || new URLSearchParams(window.location.search).get("play") !== "1") return;
    // Deferred so a StrictMode double effect cancels the first attempt instead of skipping the second.
    const t = window.setTimeout(() => {
      autoplayed.current = true;
      start("replay");
    }, 0);
    return () => window.clearTimeout(t);
  }, [start]);

  const stop = () => {
    abort.current?.abort();
    dispatch({ type: "stop" });
  };

  const showEvidence = (ids: string[], el: HTMLElement) => {
    opener.current = el;
    // Selecting the same evidence again clears the selection.
    const same = ids.length === highlight.length && ids.every((id) => highlight.includes(id));
    if (same) {
      setHighlight([]);
      return;
    }
    setHighlight(ids);
    setFocusToken((n) => n + 1);
  };
  const openSource = (s: LedgerSource, el: HTMLElement) => {
    opener.current = el;
    setDrawer(s);
  };
  const closeDrawer = useCallback(() => {
    setDrawer(null);
    opener.current?.focus();
  }, []);

  const exportJson = () => {
    if (!cf) return;
    const blob = new Blob([JSON.stringify(cf, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `autellio-${cf.caseId}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1_000);
    setExported(true);
  };

  const level = view.verdict?.level ?? null;
  const progress = progressOf(view);
  const moments = keyMoments(view);
  const chat = conversation(view);
  const { working, from } = handoffOf(view);
  const pct = Math.round((progress.done / progress.total) * 100);
  const chatCounts = { Investigator: 0, Reader: 0, Code: 0, Skeptic: 0 };
  for (const m of chat) chatCounts[m.actor]++;
  const statusLine =
    view.phase === "running"
      ? view.mode === "replay"
        ? "Playing recorded investigation"
        : "Running"
      : view.phase === "done"
        ? "Investigation complete"
        : view.phase === "stopped"
          ? "Investigation stopped. Results so far are shown below."
          : view.phase === "error"
            ? "Investigation stopped"
            : "Ready";
  const playLabel = mode === "replay" ? "Play the AI investigation" : "Run the AI agents live";

  return (
    <>
      {/* Case header: the car, the part, the question this case answers, and the one control strip. */}
      <div className="border-b border-rule bg-sheet">
        <div className="mx-auto max-w-[1280px] px-4 pb-5 pt-5 sm:px-8">
          <Link href={back?.href ?? "/#cases"} className="text-small text-chassis underline-offset-2 hover:underline">
            {back?.label ?? "All cases"}
          </Link>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
            <div className="min-w-0">
              <h1 className="font-display text-h1 tracking-[-0.01em] sm:text-[2.5rem] sm:leading-[2.75rem]">
                {vehicle}, <span className="text-graphite">{group.toLowerCase()}</span>
              </h1>
              {question ? <p className="prose-measure mt-1 text-h3 font-normal text-graphite">{question}</p> : null}
            </div>
            <p className="flex flex-wrap items-center gap-2 pt-2" aria-live="polite">
              {level ? <VerdictChip level={level} /> : null}
              <span className="text-small text-graphite">
                {running ? `${view.mode === "live" ? "Running live" : "Playing"}, step ${progress.done} of ${progress.total}` : statusLine}
              </span>
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-rule bg-vellum/50 px-4 py-3">
            <ModeSwitch mode={mode} onMode={setMode} liveEnabled={liveEnabled} speed={speed} onSpeed={setSpeed} disabled={running} busy={busy} recordedAvailable={recorded} />
            <div className="flex items-center gap-3">
              {view.mode === "replay" && recordedAt ? <span className="hidden text-small text-graphite md:inline">Recorded {fmtRecorded(recordedAt)}</span> : null}
              {running ? (
                <button type="button" onClick={stop} className="btn btn-quiet btn-lg border-ink">
                  Stop
                </button>
              ) : (
                <span className="flex flex-col items-end gap-1">
                  <button type="button" onClick={() => start(mode)} disabled={mode === "live" && liveEnabled === false} className="btn btn-primary btn-lg">
                    {view.phase === "done" ? `${playLabel} again` : playLabel}
                  </button>
                  {mode === "live" && liveEnabled !== false ? (
                    <span className="text-small text-graphite">Takes about a minute; you can watch each step.</span>
                  ) : null}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto grid w-full max-w-[1280px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 sm:px-8 xl:grid-cols-[340px_minmax(0,1fr)]">
        <RoutingSheet view={view} recordedCostUsd={recordedCostUsd} />

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          {uiError ? <ErrorCard message={uiError} onPlay={mode === "replay" || !recorded ? undefined : () => { setMode("replay"); start("replay"); }} /> : null}
          {view.phase === "error" && view.error ? (
            <ErrorCard message={view.error.message} onPlay={recorded ? () => { setMode("replay"); start("replay"); } : undefined} />
          ) : null}

          <article aria-label="Case file" className="panel">
            {cf ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-2.5">
                  <div role="radiogroup" aria-label="How much detail to show" className="inline-flex overflow-hidden rounded-[8px] border border-rule">
                    {([
                      ["summary", "Summary"],
                      ["full", "Full investigation"],
                    ] as const).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={layout === v}
                        onClick={() => setLayout(v)}
                        className={`hit-control px-3 py-1.5 text-small font-medium transition-colors duration-100 ${layout === v ? "bg-ink text-white" : "text-ink hover:bg-chassis-tint"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-small text-graphite">{layout === "summary" ? "Plain answers first. Every detail is one click away." : "Every step, number, and source."}</p>
                </div>
                {layout === "full" ? <SectionIndex active={active} /> : null}

                <section id="verdict" aria-labelledby="verdict-heading" className="scroll-mt-16">
                  <h2 id="verdict-heading" className="sr-only">
                    Verdict
                  </h2>
                  <div className="grid gap-6 p-6 md:grid-cols-[300px_minmax(0,1fr)]">
                    <VerdictTag id="case" level={level} vehicle={vehicle} group={group} downgradedBy={view.verdict?.downgradedBy} stamp />
                    <div className="grid content-center gap-2">
                      {level ? <p className="font-display text-h3 font-semibold">{verdictSubLabel(level)}</p> : null}
                      <div className="mt-1 rounded-[10px] border border-rule bg-vellum/50 px-4 py-3">
                        <h3 className="text-small font-medium text-graphite">What this means for you</h3>
                        <p className="prose-measure mt-1">{cf.buyerSummary}</p>
                        <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer" className="mt-1 inline-block text-small text-chassis underline-offset-2 hover:underline">
                          Check a specific car&apos;s open recalls at nhtsa.gov
                        </a>
                      </div>
                      <p className="text-small">{COPY.NO_RATES}</p>
                      <p className="text-small text-graphite">
                        Data snapshot {dataSnapshotDate}.{view.mode === "replay" && recordedAt ? ` Recorded run, ${fmtRecorded(recordedAt)}.` : " Live run."}
                      </p>
                    </div>
                  </div>
                  {layout === "full" ? <Findings caseFile={cf} /> : null}
                  {layout === "full" ? <KeyMoments moments={moments} live={false} /> : null}
                  {layout === "full" ? <AgentConversation messages={chat} /> : null}
                </section>

                {layout === "summary" ? (
                  <CaseSummary
                    caseFile={cf}
                    onFull={openFull}
                    onExport={exportJson}
                    exported={exported}
                    story={
                      <>
                        <KeyMoments moments={moments} live={false} />
                        <AgentConversation messages={chat} />
                      </>
                    }
                  />
                ) : (
                  <>
                    <SkepticReview caseFile={cf} />
                    <CheckPanels caseFile={cf} highlight={highlight} onEvidence={showEvidence} />
                    <Timeline caseFile={cf} />
                    <ClaimsWithMargin caseFile={cf} highlight={highlight} onEvidence={showEvidence} />
                    <EvidenceLedger caseFile={cf} highlight={highlight} focusToken={focusToken} onSource={openSource} onClear={() => setHighlight([])} />
                    <div className="flex flex-wrap items-center gap-3 border-t border-rule px-6 py-5">
                      <button type="button" onClick={exportJson} className="btn btn-secondary">
                        Download case file (JSON)
                      </button>
                      <span className="text-small text-graphite" aria-live="polite">
                        {exported ? `Downloaded autellio-${cf.caseId}.json.` : "The full case file: checks, sources, findings, doubts, and limits used."}
                      </span>
                    </div>
                  </>
                )}
              </>
            ) : running || chat.length > 0 ? (
              /* While the agents work: what is happening now, who is working, and their conversation, first. */
              <section aria-labelledby="live-heading" className="px-6 py-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-small text-graphite">{running ? (view.mode === "live" ? "Live run" : "Recorded run") : "Stopped"}</p>
                  {running ? <p className="tnum text-small text-graphite">{elapsed} s elapsed</p> : null}
                </div>
                <h2 id="live-heading" className="mt-1 font-display text-h2" aria-live="polite">
                  {running ? (progress.currentName ?? (recorded ? "Starting" : <>Getting this car&apos;s public record from <Term term="NHTSA">NHTSA</Term></>)) : "Investigation stopped"}
                </h2>
                <div
                  role="progressbar"
                  aria-label="Investigation progress"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done}
                  className="mt-3 h-1.5 w-full overflow-hidden rounded-[2px] bg-rule"
                >
                  <div className="h-full bg-chassis transition-[transform] duration-300 ease-out" style={{ width: "100%", transform: `translateX(${pct - 100}%)` }} />
                </div>
                <p className="mt-1.5 text-small text-graphite">
                  Step {progress.done} of {progress.total}. {running ? "The answer appears here when the agents finish." : "Results so far are shown below. Press Play to start again."}
                </p>
                <div className="mt-5">
                  <OrchestrationMap working={running ? working : null} from={running ? from : null} counts={chatCounts} finished={!running} />
                </div>
                <div className="mt-4">
                  <ConversationFeed messages={chat} live={running} working={running ? working : null} />
                </div>
              </section>
            ) : (
              /* Before the first run: who the agents are and what this case will answer. */
              <section aria-labelledby="intro-heading" className="grid gap-6 px-6 py-6">
                <div>
                  <h2 id="intro-heading" className="font-display text-h2">
                    Watch three AI agents investigate this car
                  </h2>
                  <p className="prose-measure mt-2 text-graphite">
                    The investigator plans and picks cars to compare. The reader quotes owner complaints word for word. A second-opinion agent challenges the findings. Code does every count and sets the verdict.
                  </p>
                </div>
                <OrchestrationMap working={null} from={null} counts={chatCounts} finished={false} />
                <div>
                  <h3 className="text-small font-medium text-graphite">This case answers three questions</h3>
                  <ol className="mt-2 grid gap-2 md:grid-cols-3">
                    {Object.values(QUESTIONS).map((q, i) => (
                      <li key={q} className="flex gap-3 rounded-[10px] border border-rule px-4 py-3">
                        <span className="tnum text-graphite">{i + 1}</span>
                        <span>{q}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-5">
                  <button type="button" onClick={() => start(mode)} disabled={mode === "live" && liveEnabled === false} className="btn btn-primary btn-lg">
                    {playLabel}
                  </button>
                  <span className="text-small text-graphite">
                    {mode === "replay" ? "About 30 seconds at 2×. Nothing to sign in to, nothing to pay." : "Takes about a minute. Every step shows as it happens."}
                  </span>
                </div>
              </section>
            )}
          </article>
        </div>
      </main>
      <ExcerptDrawer presetId={evidenceKey ?? presetId} source={drawer} onClose={closeDrawer} />
    </>
  );
}
