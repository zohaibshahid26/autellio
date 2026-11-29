"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DemoTimeline } from "@/lib/client/demo";
import type { ActorLabel, ChatMessage } from "@/lib/client/runView";
import { AgentStage } from "./AgentStage";
import { VerdictTag } from "./VerdictTag";

const RULE: Record<ActorLabel, string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };

/**
 * The landing-page simulation (DESIGN §6.20): a recorded investigation replayed in miniature from its real
 * events. Lines appear at a steady pace (recorded order, compressed time), the agents light up as they
 * work, and the verdict tag stamps at the end. Starts when visible; pausable; static under reduced motion.
 */
export function HeroDemo({ timeline, vehicle, group, presetId }: { timeline: DemoTimeline; vehicle: string; group: string; presetId: string }) {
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
    const t = window.setTimeout(() => setI((x) => x + 1), frame.message ? 900 : 180);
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
  const recent = lines.slice(-3);

  return (
    <figure ref={box} className="overflow-hidden rounded-[10px] border border-white/15 bg-sheet text-ink shadow-[0_24px_64px_-24px_rgb(0_0_0/0.5)]" aria-label={`Demo: a recorded investigation of the ${vehicle}, ${group.toLowerCase()}`}>
      <div className="flex items-baseline justify-between gap-3 border-b border-rule px-4 py-3">
        <p className="font-medium">
          {vehicle}, {group.toLowerCase()}
        </p>
        <p className="tnum shrink-0 text-small text-graphite" aria-live="off">
          {finished ? "Investigation complete" : current ? `Step ${current.step} of ${timeline.totalSteps}` : "Ready"}
        </p>
      </div>
      <div className="h-1 bg-rule" aria-hidden="true">
        <div className="h-full bg-chassis transition-[width] duration-300 ease-out" style={{ width: `${Math.round(((current?.step ?? 0) / timeline.totalSteps) * 100)}%` }} />
      </div>

      <div className="px-4 pt-4">
        <AgentStage working={finished ? null : (current?.working ?? null)} counts={counts} finished={finished} compact />
      </div>

      <div className="min-h-[13.5rem] px-4 pb-4">
        {finished && timeline.verdict ? (
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <VerdictTag id="demo" level={timeline.verdict} vehicle={vehicle} group={group} downgradedBy={timeline.downgradedBy} stamp />
            <div className="text-small">
              <p className="text-graphite">
                {lines.length} notes from {Object.values(counts).filter((n) => n > 0).length} agents and the code, in the order they happened.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={`/case/${presetId}?play=1`}
                  className="btn btn-primary btn-sm"
                >
                  Open the full case
                </Link>
                <button type="button" onClick={play} className="btn btn-quiet btn-sm">
                  Play again
                </button>
              </div>
            </div>
          </div>
        ) : (
          <ol className="grid gap-2" aria-live="polite">
            {recent.map((m) => (
              <li key={m.key} className={`anim-value border-l-[3px] pl-3 ${RULE[m.actor]}`}>
                <p className="text-small font-medium">{m.actor}</p>
                <p className="line-clamp-2 text-small text-ink">{m.text}</p>
              </li>
            ))}
            {recent.length === 0 ? <li className="text-small text-graphite">The investigation starts in a moment.</li> : null}
          </ol>
        )}
      </div>

      <figcaption className="flex items-center justify-between gap-3 border-t border-rule px-4 py-2 text-small text-graphite">
        <span>A recorded run, sped up. Every line comes from the real investigation.</span>
        {!finished ? (
          <button type="button" onClick={() => (playing ? setPlaying(false) : play())} className="shrink-0 text-chassis underline-offset-2 hover:underline">
            {playing ? "Pause" : "Play"}
          </button>
        ) : null}
      </figcaption>
    </figure>
  );
}
