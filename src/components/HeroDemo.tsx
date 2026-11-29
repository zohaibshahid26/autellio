"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DemoTimeline } from "@/lib/client/demo";
import type { PlainAnswer } from "@/lib/client/plainAnswers";
import type { ActorLabel, ChatMessage } from "@/lib/client/runView";
import { ACTOR_NAME } from "@/lib/client/plainWords";
import { OrchestrationMap } from "./OrchestrationMap";
import { VerdictTag } from "./VerdictTag";
import { TONE } from "./case/CaseSummary";

const RULE: Record<ActorLabel, string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };

/**
 * The landing-page simulation (DESIGN §6.20): a recorded investigation replayed in miniature from its real
 * events. The step name and the agent at work are always visible; the newest line is the largest; the run
 * ends on the verdict tag and the three plain answers from the recorded case file. Everything shown comes
 * from the replay file. Starts when visible; pausable; shows the finished state under reduced motion.
 */
export function HeroDemo({
  timeline,
  answers,
  vehicle,
  group,
  presetId,
}: {
  timeline: DemoTimeline;
  answers: PlainAnswer[];
  vehicle: string;
  group: string;
  presetId: string;
}) {
  const total = timeline.frames.length;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const started = useRef(false);

  const play = useCallback(() => {
    setI((x) => (x >= total ? 0 : x));
    setPlaying(true);
  }, [total]);

  // Start once the panel scrolls into view; reduced motion shows the finished run instead.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = window.setTimeout(() => setI(total), 0);
      return () => window.clearTimeout(t);
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !started.current) {
        started.current = true;
        setPlaying(true);
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [total]);

  useEffect(() => {
    if (!playing) return;
    if (i >= total) {
      const t = window.setTimeout(() => setPlaying(false), 0);
      return () => window.clearTimeout(t);
    }
    const frame = timeline.frames[i];
    const t = window.setTimeout(() => setI((x) => x + 1), frame.message ? 1100 : 200);
    return () => window.clearTimeout(t);
  }, [playing, i, total, timeline.frames]);

  const shown = timeline.frames.slice(0, i);
  const current = shown.at(-1) ?? null;
  const finished = i >= total;
  const counts: Record<ActorLabel, number> = { Investigator: 0, Reader: 0, Code: 0, Skeptic: 0 };
  const lines: ChatMessage[] = [];
  for (const f of shown) {
    if (f.message) {
      counts[f.message.actor]++;
      lines.push(f.message);
    }
  }
  const newest = lines.at(-1) ?? null;
  const earlier = lines.slice(-3, -1);
  const pct = Math.round(((finished ? timeline.totalSteps : (current?.step ?? 0)) / timeline.totalSteps) * 100);

  return (
    <figure
      ref={box}
      className="overflow-hidden rounded-[12px] border border-white/15 bg-sheet text-ink shadow-[0_24px_64px_-24px_rgb(0_0_0/0.5)]"
      aria-label={`Demo: a recorded investigation of the ${vehicle}, ${group.toLowerCase()}`}
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-rule px-5 py-3">
        <p className="font-medium">
          {vehicle}, {group.toLowerCase()}
        </p>
        <p className="tnum shrink-0 text-small text-graphite" aria-live="off">
          {finished ? "Finished" : current ? `Step ${current.step} of ${timeline.totalSteps}` : "Starting"}
        </p>
      </div>
      <div className="h-1 bg-rule" aria-hidden="true">
        <div className="h-full bg-chassis transition-[width] duration-300 ease-out" style={{ width: `${pct}%` }} />
      </div>

      <div className="px-5 pt-4">
        <p className="text-small text-graphite">{finished ? "The answer" : "Now"}</p>
        <p className="font-display text-h3 font-semibold">{finished ? "Investigation complete" : (current?.stepName ?? "Getting the data ready")}</p>
        {!finished ? (
          <div className="mt-3">
            <OrchestrationMap working={current?.working ?? null} from={current?.from ?? null} counts={counts} finished={false} compact />
          </div>
        ) : null}
      </div>

      <div className="min-h-[12rem] px-5 pb-5 pt-1">
        {finished && timeline.verdict ? (
          <div className="mt-3 grid gap-4">
            <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
              <VerdictTag id="demo" level={timeline.verdict} vehicle={vehicle} group={group} downgradedBy={timeline.downgradedBy} stamp />
              <ul className="grid gap-2 text-small">
                {answers.map((a) => (
                  <li key={a.check}>
                    <span className="block text-graphite">{a.question}</span>
                    <span className={`font-medium ${TONE[a.tone].text}`}>
                      {TONE[a.tone].glyph} {a.answer}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/case/${presetId}?play=1`} className="btn btn-primary btn-sm">
                Watch the full investigation
              </Link>
              <button type="button" onClick={play} className="btn btn-quiet btn-sm">
                Play the demo again
              </button>
            </div>
          </div>
        ) : (
          <ol className="grid gap-2" aria-live="polite">
            {earlier.map((m) => (
              <li key={m.key} className={`border-l-[3px] pl-3 opacity-60 ${RULE[m.actor]}`}>
                <p className="line-clamp-1 text-small">
                  <span className="font-medium">{ACTOR_NAME[m.actor]}:</span> {m.text}
                </p>
              </li>
            ))}
            {newest ? (
              <li key={newest.key} className={`anim-value rounded-[8px] border-l-[3px] bg-vellum px-3 py-2 ${RULE[newest.actor]}`}>
                <p className="text-small font-medium">{ACTOR_NAME[newest.actor]}</p>
                <p className="line-clamp-3">{newest.text}</p>
              </li>
            ) : (
              <li className="text-small text-graphite">{current ? "The orchestrator is gathering and counting the public record. The AI agents start next." : "The AI agents start in a moment."}</li>
            )}
          </ol>
        )}
      </div>

      <figcaption className="flex items-center justify-between gap-3 border-t border-rule px-5 py-2 text-small text-graphite">
        <span>A real recorded run, sped up.</span>
        {!finished ? (
          <button type="button" onClick={() => (playing ? setPlaying(false) : play())} className="shrink-0 text-chassis underline-offset-2 hover:underline">
            {playing ? "Pause" : "Play"}
          </button>
        ) : null}
      </figcaption>
    </figure>
  );
}
