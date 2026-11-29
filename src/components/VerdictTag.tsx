import { VERDICT_COPY, type Verdict } from "@/lib/config";

/**
 * The Verdict Tag (DESIGN §6.4): a quality-hold hang tag with a punched eyelet
 * (a real hole, via an SVG mask) and a perforated right edge. The only
 * saturated object on screen. The shape keeps its proportions at any width, so the text is sized to the
 * tag's own width (container units): the longest label fits whether the tag is 200 or 300 px wide.
 */
const FILL: Record<Verdict, { fill: string; text: string; sub: string }> = {
  WARRANTS_ENGINEERING_REVIEW: { fill: "var(--color-telltale-red)", text: "text-white", sub: "text-white/90" },
  WATCH: { fill: "var(--color-telltale-amber)", text: "text-ink", sub: "text-ink/80" },
  INSUFFICIENT_EVIDENCE: { fill: "var(--color-steel)", text: "text-ink", sub: "text-graphite" },
};

export interface VerdictTagProps {
  level: Verdict | null;
  vehicle: string;
  group: string;
  downgradedBy?: string[];
  stamp?: boolean;
  /** Unique per page, for the SVG mask id. */
  id: string;
}

export function VerdictTag({ level, vehicle, group, downgradedBy = [], stamp = false, id }: VerdictTagProps) {
  const pending = level === null;
  const style = pending ? null : FILL[level];
  const copy = pending ? null : VERDICT_COPY[level];
  const maskId = `tag-hole-${id}`;
  return (
    <figure
      className={`@container relative w-full max-w-[300px] ${stamp && !pending ? "anim-stamp" : ""}`}
      aria-label={pending ? "Verdict pending" : `Verdict: ${copy!.label}`}
      role="img"
    >
      <svg viewBox="0 0 300 150" className="block h-auto w-full drop-shadow-[0_1px_0_color-mix(in_srgb,var(--color-ink)_8%,transparent)]" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect width="300" height="150" fill="white" />
            <circle cx="24" cy="75" r="7" fill="black" />
          </mask>
        </defs>
        <polygon
          points="26,1 299,1 299,149 26,149 1,124 1,26"
          mask={`url(#${maskId})`}
          fill={pending ? "var(--color-sheet)" : style!.fill}
          stroke={pending ? "var(--color-rule)" : "none"}
          strokeWidth="1.5"
          strokeDasharray={pending ? "5 4" : undefined}
        />
        <circle cx="24" cy="75" r="7" fill="none" stroke={pending ? "var(--color-rule)" : "color-mix(in srgb, var(--color-ink) 25%, transparent)"} strokeWidth="1" />
        <line x1="286" y1="8" x2="286" y2="142" stroke={pending ? "var(--color-rule)" : "color-mix(in srgb, var(--color-ink) 28%, transparent)"} strokeWidth="1.25" strokeDasharray="3 4" />
      </svg>
      <figcaption className="absolute inset-y-0 left-[16%] right-[8%] flex flex-col justify-center gap-[1.5cqw] overflow-hidden">
        <span className={`font-display text-[clamp(0.95rem,7.4cqw,1.5rem)] font-semibold leading-[1.08] tracking-[-0.01em] [text-wrap:balance] ${pending ? "text-graphite" : style!.text}`}>
          {pending ? "Verdict pending" : copy!.label}
        </span>
        <span className={`text-[clamp(0.7rem,4.4cqw,0.875rem)] leading-snug ${pending ? "text-graphite" : style!.sub}`}>
          {vehicle}, {group.toLowerCase()}
        </span>
        {!pending && downgradedBy.length > 0 ? (
          <span className={`text-[clamp(0.65rem,3.9cqw,0.75rem)] leading-snug ${style!.sub}`}>Lowered by the second opinion</span>
        ) : null}
      </figcaption>
    </figure>
  );
}

export function verdictSubLabel(level: Verdict): string {
  return VERDICT_COPY[level].subLabel;
}
