"use client";

import { useEffect, useRef } from "react";
import type { ActorLabel, ChatMessage } from "@/lib/client/runView";
import { ACTOR_NAME } from "@/lib/client/plainWords";

const RULE: Record<ActorLabel, string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };
const ROLE: Record<ActorLabel, string> = {
  Investigator: "plans and decides what to check",
  Reader: "reads owner complaints",
  Code: "routes work, counts and checks",
  Skeptic: "gives the second opinion",
};

/**
 * The run as a conversation between the agents and the code (DESIGN §6.18). Built from the event
 * stream by `conversation()`; no new model calls. While live, it follows the newest message unless
 * the reader has scrolled up, and shows who is working now.
 */
export function ConversationFeed({ messages, live, working }: { messages: ChatMessage[]; live: boolean; working: ActorLabel | null }) {
  const box = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (!el || !live || !pinned.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, live]);

  return (
    <div
      ref={box}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
      className={live ? "max-h-[440px] overflow-y-auto" : ""}
    >
      <ol className="grid gap-3" aria-live={live ? "polite" : undefined} aria-relevant="additions">
        {messages.map((m) => (
          <li key={m.key} className="anim-value grid gap-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
            <p className={`border-l-[3px] pl-2 text-small ${RULE[m.actor]}`}>
              <span className="font-medium text-ink">{ACTOR_NAME[m.actor]}</span>
              <span className="block text-graphite sm:hidden lg:block">{ROLE[m.actor]}</span>
            </p>
            <div className={`rounded-[10px] border border-rule px-3 py-2 ${m.actor === "Code" ? "bg-vellum/50" : "bg-sheet"}`}>
              <p className="prose-measure">{m.text}</p>
              {m.bullets?.length ? (
                <ol className="mt-1.5 grid list-decimal gap-1 pl-5 text-small text-graphite">
                  {m.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ol>
              ) : null}
            </div>
          </li>
        ))}
        {live && working ? (
          <li className="grid gap-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3" aria-hidden="true">
            <p className={`border-l-[3px] pl-2 text-small ${RULE[working]}`}>
              <span className="font-medium text-ink">{working}</span>
            </p>
            <p className="px-3 py-2 text-small text-graphite">
              is working <span className="anim-typing">…</span>
            </p>
          </li>
        ) : null}
      </ol>
    </div>
  );
}
