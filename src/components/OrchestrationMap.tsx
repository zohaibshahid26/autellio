import type { ActorLabel } from "@/lib/client/runView";
import { ACTOR_NAME } from "@/lib/client/plainWords";

/**
 * The orchestration map (DESIGN §6.24): the three AI agents (marked "AI") around the code hub, drawn as a live diagram.
 * The actor at work is outlined and pulses; the handoff that brought the work there animates along its
 * edges. Every handoff runs through code, and the Skeptic's only line is to code, so it never sees the
 * investigator's reasoning. Driven entirely by props folded from real run events. Hand-built SVG, two
 * layouts (wide and tall) so the text stays readable on phones. Status is always a word, never colour alone.
 */

type Box = { x: number; y: number; w: number; h: number };
type Layout = { vb: [number, number]; nodes: Record<ActorLabel, Box>; labels: boolean };

/** Wide, with labels on each line: for full-width panels. */
const WIDE: Layout = {
  vb: [724, 284],
  labels: true,
  nodes: {
    Investigator: { x: 2, y: 100, w: 166, h: 84 },
    Code: { x: 279, y: 92, w: 166, h: 100 },
    Reader: { x: 556, y: 10, w: 166, h: 84 },
    Skeptic: { x: 556, y: 190, w: 166, h: 84 },
  },
};
/** Wide without line labels: for narrow panels such as the landing demo. */
const COMPACT: Layout = {
  vb: [560, 270],
  labels: false,
  nodes: {
    Investigator: { x: 2, y: 93, w: 160, h: 84 },
    Code: { x: 200, y: 85, w: 160, h: 100 },
    Reader: { x: 398, y: 2, w: 160, h: 84 },
    Skeptic: { x: 398, y: 184, w: 160, h: 84 },
  },
};
const TALL: Layout = {
  vb: [340, 470],
  labels: false,
  nodes: {
    Reader: { x: 85, y: 4, w: 170, h: 84 },
    Code: { x: 85, y: 186, w: 170, h: 100 },
    Investigator: { x: 4, y: 382, w: 160, h: 84 },
    Skeptic: { x: 176, y: 382, w: 160, h: 84 },
  },
};

const ROLE: Record<ActorLabel, string> = {
  Investigator: "Plans, picks, writes",
  Reader: "Quotes complaints",
  Code: "Routes, counts, checks",
  Skeptic: "Doubts the findings",
};
/** What travels along each agent's line to the code hub. */
const EDGE_LABEL: Record<Exclude<ActorLabel, "Code">, string> = {
  Investigator: "plan, picks, findings",
  Reader: "exact quotes",
  Skeptic: "findings only",
};
const ACCENT: Record<ActorLabel, string> = {
  Investigator: "var(--color-ink)",
  Reader: "var(--color-graphite)",
  Code: "var(--color-field)",
  Skeptic: "var(--color-redpencil)",
};
const AGENTS = ["Investigator", "Reader", "Skeptic"] as const;
const ORDER: ActorLabel[] = ["Investigator", "Code", "Reader", "Skeptic"];

const center = (b: Box) => ({ cx: b.x + b.w / 2, cy: b.y + b.h / 2 });

/** The point where the segment from the box centre towards (tx, ty) leaves the box. */
function exitPoint(b: Box, tx: number, ty: number) {
  const { cx, cy } = center(b);
  const dx = tx - cx;
  const dy = ty - cy;
  const s = Math.min(dx === 0 ? Infinity : b.w / 2 / Math.abs(dx), dy === 0 ? Infinity : b.h / 2 / Math.abs(dy));
  return { x: cx + dx * s, y: cy + dy * s };
}

export interface OrchestrationMapProps {
  /** The actor at work now, or null before the run or after it. */
  working: ActorLabel | null;
  /** The actor that handed the work over (for the animated handoff), or null. */
  from: ActorLabel | null;
  /** Notes each actor has written so far. */
  counts: Record<ActorLabel, number>;
  finished: boolean;
  /** Animate the handoff edges (off for still diagrams such as the stepper preview). */
  animate?: boolean;
  /** What `counts` counts, for the status line ("Done, 2 notes"). */
  unit?: string;
  /** Leave out the line labels (for narrow panels). */
  compact?: boolean;
}

function statusOf(a: ActorLabel, p: OrchestrationMapProps): string {
  if (!p.finished && p.working === a) return "Working";
  const unit = p.unit ?? "note";
  if (p.counts[a] > 0) return `Done, ${p.counts[a]} ${p.counts[a] === 1 ? unit : `${unit}s`}`;
  return p.finished ? "No notes" : "Waiting";
}

function MapSvg({ layout, p, className }: { layout: Layout; p: OrchestrationMapProps; className: string }) {
  const hub = layout.nodes.Code;
  const hc = center(hub);
  const active = new Set<ActorLabel>();
  if (!p.finished && p.working) active.add(p.working);
  return (
    <svg viewBox={`0 0 ${layout.vb[0]} ${layout.vb[1]}`} className={className} role="img" aria-hidden="true">
      {AGENTS.map((a) => {
        const b = layout.nodes[a];
        const c = center(b);
        const start = exitPoint(b, hc.cx, hc.cy);
        const end = exitPoint(hub, c.cx, c.cy);
        const flowIn = !p.finished && p.animate !== false && p.from === a && p.working !== a;
        const flowOut = !p.finished && p.animate !== false && p.working === a && p.from !== a && p.from !== null;
        const lit = flowIn || flowOut || (!p.finished && p.working === a);
        const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
        return (
          <g key={a}>
            <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="var(--color-rule)" strokeWidth={2} />
            {lit ? (
              <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke="var(--color-chassis)"
                strokeWidth={2.5}
                strokeLinecap="round"
                className={flowIn ? "edge-flow-in" : flowOut ? "edge-flow-out" : undefined}
              />
            ) : null}
            {layout.labels ? (
              <text x={mid.x} y={mid.y + (a === "Investigator" ? -9 : a === "Reader" ? -8 : 18)} textAnchor="middle" fontSize={11} fill="var(--color-graphite)">
                {EDGE_LABEL[a]}
              </text>
            ) : null}
          </g>
        );
      })}
      {ORDER.map((a) => {
        const b = layout.nodes[a];
        const on = active.has(a);
        const done = !on && p.counts[a] > 0;
        return (
          <g key={a}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={10}
              fill={on ? "var(--color-chassis-tint)" : done || p.finished ? "var(--color-sheet)" : "var(--color-vellum)"}
              stroke={on ? "var(--color-chassis)" : "var(--color-rule)"}
              strokeWidth={on ? 2.5 : 1.5}
            />
            <rect x={b.x} y={b.y + 10} width={4} height={b.h - 20} rx={2} fill={ACCENT[a]} />
            <text x={b.x + 16} y={b.y + 28} fontSize={15} fontWeight={600} fill="var(--color-ink)">
              {ACTOR_NAME[a]}
            </text>
            <text x={b.x + 16} y={b.y + 48} fontSize={12} fill="var(--color-graphite)">
              {ROLE[a]}
            </text>
            <text x={b.x + 16} y={b.y + b.h - 14} fontSize={12} fontWeight={on ? 600 : 400} fill={on ? "var(--color-chassis)" : "var(--color-graphite)"}>
              {statusOf(a, p)}
            </text>
            {a !== "Code" ? (
              <g aria-hidden="true">
                <rect x={b.x + b.w - 34} y={b.y + 13} width={24} height={17} rx={4} fill="var(--color-chassis-tint)" stroke="var(--color-chassis)" strokeWidth={1} />
                <text x={b.x + b.w - 22} y={b.y + 25.5} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--color-chassis)">
                  AI
                </text>
              </g>
            ) : null}
            {on ? <circle cx={b.x + b.w - 16} cy={b.y + b.h - 18} r={5} fill="var(--color-chassis)" className="anim-typing" /> : null}
          </g>
        );
      })}
    </svg>
  );
}

export function OrchestrationMap(props: OrchestrationMapProps) {
  const summary = ORDER.map((a) => `${ACTOR_NAME[a]}: ${statusOf(a, props)}`).join("; ");
  return (
    <div>
      <p className="sr-only">
        The AI agents and the orchestrator. {summary}.{props.from && props.working && props.from !== props.working ? ` Handoff from ${ACTOR_NAME[props.from]} to ${ACTOR_NAME[props.working]}.` : ""}
      </p>
      <MapSvg layout={props.compact ? COMPACT : WIDE} p={props} className="hidden h-auto w-full sm:block" />
      <MapSvg layout={TALL} p={props} className="mx-auto block h-auto w-full max-w-[340px] sm:hidden" />
    </div>
  );
}
