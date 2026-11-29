import Link from "next/link";
import type { ReactNode } from "react";
import { PresetTable, type PresetRow } from "@/components/PresetTable";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroDemo } from "@/components/HeroDemo";
import { NhtsaText, Term } from "@/components/Term";
import { QuickCarInput } from "@/components/QuickCarInput";
import { VerdictChip } from "@/components/VerdictChip";
import { AiBadge } from "@/components/AiBadge";
import { complaintsInGroup, recallsInGroup } from "@/lib/defectMath/incidents";
import { vehicleLabel } from "@/lib/defectMath/types";
import { listSnapshotVehicles, loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { storyFor } from "@/lib/data/stories";
import { demoTimeline } from "@/lib/client/demo";
import { stripRefs, type ActorLabel } from "@/lib/client/runView";
import { plainLabel } from "@/lib/client/plainWords";
import { DOUBT, DOUBT_KIND, plainAnswers } from "@/lib/client/plainAnswers";
import { relabelForReplay } from "@/lib/replay/player";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { hasValidReplay, loadReplay } from "@/lib/replay/store";

/** Who uses the answer, and for which decision (SPEC §3), in plain words. */
const AUDIENCE = [
  {
    who: "Car marketplaces, lenders and insurers",
    asks: "Does this car need an inspection, a warning to the buyer, or a different price?",
    gets: "A verdict and the evidence to back a listing, a loan or a premium decision.",
  },
  {
    who: "Quality teams at carmakers and suppliers",
    asks: "Did a recall miss some cars, and did the fix really work?",
    gets: "An early signal from public data, with every owner quote and recall traced.",
  },
  {
    who: "People buying a used car",
    asks: "Is this car's known problem actually fixed?",
    gets: "One plain sentence to act on before they buy.",
  },
];

/** The workflow, in run order. Actor rule colors match the case page. */
const WORKFLOW: { actor: Exclude<ActorLabel, "Code"> | "Orchestrator" | "You"; title: string; text: string }[] = [
  { actor: "You", title: "Pick any car", text: "Any make, model and year that owners have filed complaints about with NHTSA." },
  { actor: "Orchestrator", title: "Gather the public record", text: "Complaints and recalls for that car and its neighbouring years, cleaned, counted and stripped of personal details." },
  { actor: "Investigator", title: "Plan and dig", text: "Decides what to test, then picks which other years and sister cars to compare, based on what it just found." },
  { actor: "Reader", title: "Read what owners wrote", text: "Tags each complaint and quotes the owner word for word, so findings rest on real text." },
  { actor: "Skeptic", title: "Get a second opinion", text: "A separate agent challenges every finding against the sources. It can only lower the verdict." },
  { actor: "Orchestrator", title: "Give the answer", text: "A verdict, three plain answers, and the source behind every number." },
];
const RULE: Record<Exclude<ActorLabel, "Code"> | "Orchestrator" | "You", string> = { You: "border-chassis", Investigator: "border-ink", Reader: "border-graphite", Orchestrator: "border-field", Skeptic: "border-redpencil" };
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const;
const money = (usd: number) => `$${usd.toFixed(2)}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, "")}…` : s);

export default function Home() {
  // Only cases with a valid recorded run are shown (DESIGN §6.1: never shown broken).
  const presets = loadPresets().filter((p) => hasValidReplay(p.id));
  const replays = presets.map((p) => loadReplay(p.id)).flatMap((r) => (r.ok ? [r.replay] : []));
  const rows: PresetRow[] = presets.map((p) => {
    const data = loadVehicle(p.vehicle);
    const replay = loadReplay(p.id);
    const cf = replay.ok ? replay.replay.caseFile : null;
    return {
      id: p.id,
      vehicle: vehicleLabel(p.vehicle),
      component: COMPONENT_GROUP_NAMES[p.focusComponent],
      complaints: data ? complaintsInGroup(data.complaints, p.focusComponent).length : 0,
      recalls: data ? recallsInGroup(data.recalls, p.focusComponent).length : 0,
      control: p.control,
      verdict: cf ? cf.verdict.level : null,
      objections: cf ? cf.skeptic.objections.length : 0,
      story: storyFor(p.story),
    };
  });
  const sample = presets[0];
  const bundledKeys = listSnapshotVehicles().map((c) => c.key);
  const sampleReplay = replays[0] ?? null;
  const cf = sampleReplay?.caseFile ?? null;
  const dataDate = sample ? snapshotDate(sample.vehicle) : "unknown";
  const costs = replays.map((r) => r.recordedCostUsd).filter((c): c is number => typeof c === "number" && c > 0);
  const avgCost = costs.length ? costs.reduce((a, c) => a + c, 0) / costs.length : null;

  // Everything in "Why it takes agents" is read from the first case's recorded run, never typed in.
  const events = sampleReplay ? sampleReplay.events.map(relabelForReplay) : [];
  const demo = events.length ? demoTimeline(events) : null;
  const pivot = events.find((e) => e.type === "pivot.decision");
  const menu = pivot && pivot.type === "pivot.decision" ? pivot.payload.menu : [];
  const chosen = pivot && pivot.type === "pivot.decision" ? pivot.payload.chosen : [];
  const declined = pivot && pivot.type === "pivot.decision" ? pivot.payload.declined : [];
  const labelOf = (id: string) => {
    const m = menu.find((x) => x.optionId === id);
    return m ? vehicleLabel(m.vehicle) : id;
  };
  const disproveReason = chosen.map((c) => stripRefs(c.rationale)).find((r) => /disprov|negative control|rule out/i.test(r)) ?? (chosen[0] ? stripRefs(chosen[0].rationale) : null);
  const gates = events.filter((e) => e.type === "gate.result");
  const quotesKept = gates.filter((e) => e.type === "gate.result" && e.payload.gate === "G3_QUOTE" && e.payload.pass).length;
  const claimChecks = gates.filter((e) => e.type === "gate.result" && ["G1_REFS", "G2_NUMBERS", "G4_WORDING", "G5_PII"].includes(e.payload.gate)).length;
  const read = cf?.caps.NARRATIVES.used ?? 0;
  const quote = cf?.ledger.find((e) => e.kind === "quote" && typeof e.value === "string") ?? null;
  const lowered = new Set(cf?.verdict.downgradedBy ?? []);
  const doubts = [...(cf?.skeptic.objections ?? [])].sort(
    (a, b) => Number(lowered.has(b.id)) - Number(lowered.has(a.id)) || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );
  const topDoubt = doubts[0] ?? null;
  const baseChecks = cf ? plainAnswers(cf) : [];
  const firstFinding = baseChecks.find((a) => a.tone === "concern") ?? baseChecks[0] ?? null;

  const reasons: { need: string; why: string; did: ReactNode }[] = cf
    ? [
        {
          need: "Deciding what to check next",
          why: "Which other years and sister cars matter depends on what the first pass finds. A fixed script would check the same things every time.",
          did: (
            <>
              <p>
                After the first pass found {firstFinding ? `“${firstFinding.question.replace(/\?$/, "")}: ${firstFinding.answer.toLowerCase()}”` : "its first results"}, the
                Investigator picked {list(chosen.map((c) => labelOf(c.optionId)))} from the {menu.length} options the orchestrator offered, and passed on {declined.length}.
              </p>
              {disproveReason ? <p className="mt-2 border-l-[3px] border-ink pl-3 text-small text-graphite">Its reason, in its words: &ldquo;{clip(plainLabel(disproveReason), 180)}&rdquo;</p> : null}
            </>
          ),
        },
        {
          need: "Reading what owners actually wrote",
          why: "Counts can't tell that a problem came back after the recall repair. Only the owners' own words can, and there are hundreds of them.",
          did: (
            <>
              <p>
                The Reader read {read} complaints. {quotesKept} quotes passed a word-for-word check against the original text; any that didn&apos;t would have been dropped.
              </p>
              {quote ? <p className="mt-2 border-l-[3px] border-graphite pl-3 italic">&ldquo;{clip(String(quote.value), 160)}&rdquo;</p> : null}
            </>
          ),
        },
        {
          need: "Not marking its own homework",
          why: "A model that writes a conclusion and then checks it tends to agree with itself.",
          did: (
            <>
              <p>
                The Skeptic never saw the Investigator&apos;s reasoning, only the findings and their sources. It raised {cf.skeptic.objections.length}{" "}
                {cf.skeptic.objections.length === 1 ? "doubt" : "doubts"}, and the findings were {cf.brief.revised ? `revised to answer ${cf.skeptic.objections.length === 1 ? "it" : "them"}` : "kept as they were"}
                {lowered.size ? `; ${lowered.size} lowered the verdict` : ""}.
              </p>
              {topDoubt ? (
                <p className="mt-2 border-l-[3px] border-redpencil pl-3 text-small">
                  <span className="font-medium text-redpencil">{DOUBT[topDoubt.severity].word}:</span> {DOUBT_KIND[(topDoubt as { kind?: string }).kind ?? ""] ?? clip(topDoubt.text, 160)}
                </p>
              ) : null}
            </>
          ),
        },
        {
          need: "Never guessing a number",
          why: "Language models are good at judgment and unreliable at arithmetic, so they never count anything here.",
          did: (
            <p>
              Code computed every count and date, ran {claimChecks} evidence checks on the findings, and set the verdict: <VerdictChip level={cf.verdict.level} />
            </p>
          ),
        },
      ]
    : [];

  return (
    <>
      <SiteHeader />
      <div className="band-night">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-8 lg:py-20">
          {/* Hero: the promise, a type-any-car box, and a recorded investigation replaying live beside it. */}
          <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
            <div>
              <h1 className="font-display text-[clamp(2.6rem,1.7rem+3.4vw,4.25rem)] font-semibold leading-[1.02] tracking-[-0.02em] text-white">
                Did the recall fix hold?
                <br />
                AI agents find out.
              </h1>
              <p className="prose-measure mt-6 text-h3 font-normal text-night-muted">
                Type any car. Three AI agents read its public <Term term="complaint">complaints</Term> and recalls, check each other&apos;s work, and give you a verdict with the evidence for every claim.
              </p>
              <div className="mt-8">
                <QuickCarInput bundledKeys={bundledKeys} tone="dark" examples={presets.map((p) => vehicleLabel(p.vehicle))} />
              </div>
              {sample ? (
                <Link href={`/case/${sample.id}?play=1`} className="group mt-6 inline-flex items-center gap-3 text-white">
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-full border border-white/30 transition-colors duration-100 group-hover:border-white group-hover:bg-white/10">
                    <svg viewBox="0 0 12 12" className="ml-0.5 size-3" fill="currentColor">
                      <path d="M2 1.2v9.6L10.5 6Z" />
                    </svg>
                  </span>
                  <span className="font-medium underline-offset-4 group-hover:underline">Watch the AI agents investigate a real case</span>
                </Link>
              ) : null}
              <p className="prose-measure mt-5 text-small text-night-muted">
                AI agents built on Claude. Data live from <Term term="NHTSA">NHTSA</Term>. No sign-in. Watching a recorded investigation is free{avgCost ? `; a live one uses about ${money(avgCost)} of AI` : ""}.
              </p>
            </div>
            {sample && demo && cf ? (
              <HeroDemo timeline={demo} answers={plainAnswers(cf)} vehicle={vehicleLabel(cf.vehicle)} group={COMPONENT_GROUP_NAMES[cf.focusComponent]} presetId={sample.id} />
            ) : null}
          </section>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1280px] px-4 pb-24 sm:px-8">
        {/* What the system does, step by step, in run order. */}
        <section id="how-it-works" aria-labelledby="what-heading" className="scroll-mt-6 pt-16">
          <h2 id="what-heading" className="font-display text-h2">
            What Autellio.ai does
          </h2>
          <p className="prose-measure mt-2 text-graphite">One investigation, from the car you pick to the answer you can act on.</p>
          <ol className="panel mt-6 grid overflow-hidden md:grid-cols-3 xl:grid-cols-6 md:divide-x md:divide-rule">
            {WORKFLOW.map((s, i) => (
              <li key={s.title} className="relative border-b border-rule p-5 last:border-b-0 md:[&:nth-child(-n+3)]:border-b xl:border-b-0">
                <p className="flex items-center gap-2">
                  <span className="tnum grid size-7 place-items-center rounded-full bg-ink text-small font-medium text-white">{i + 1}</span>
                  <span className={`border-l-[3px] pl-2 text-small text-graphite ${RULE[s.actor]}`}>{s.actor}</span>
                  {s.actor === "Investigator" || s.actor === "Reader" || s.actor === "Skeptic" ? <AiBadge /> : null}
                </p>
                <h3 className="mt-3 font-display text-h3 font-semibold">{s.title}</h3>
                <p className="mt-1 text-small text-graphite"><NhtsaText>{s.text}</NhtsaText></p>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link href="/check" className="btn btn-primary">
              Check any car
            </Link>
            {sample ? (
              <Link href={`/case/${sample.id}?play=1`} className="btn btn-secondary">
                Watch a recorded investigation
              </Link>
            ) : null}
            {sample ? (
              <Link href={`/case/${sample.id}?mode=live`} className="btn btn-quiet">
                Run one live
              </Link>
            ) : null}
          </div>
        </section>

        {/* Why the problem needs agents, proven with what they did in one recorded case. */}
        {cf ? (
          <section aria-labelledby="why-heading" className="mt-24">
            <h2 id="why-heading" className="font-display text-h2">
              Why it takes AI agents, not one prompt or a script
            </h2>
            <p className="prose-measure mt-2 text-graphite">
              Each hard part of this problem, next to what the agents actually did in the recorded {vehicleLabel(cf.vehicle)} {COMPONENT_GROUP_NAMES[cf.focusComponent].toLowerCase()} investigation.
            </p>
            <div className="panel mt-6 overflow-hidden">
              <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] border-b border-rule bg-vellum/60 text-small text-graphite md:grid">
                <p className="px-6 py-2.5">The hard part</p>
                <p className="border-l border-rule px-6 py-2.5">What the agents did</p>
              </div>
              {reasons.map((r) => (
                <div key={r.need} className="grid border-b border-rule last:border-b-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                  <div className="px-6 py-5">
                    <h3 className="font-display text-h3 font-semibold">{r.need}</h3>
                    <p className="mt-1 text-graphite">{r.why}</p>
                  </div>
                  <div className="prose-measure border-t border-rule px-6 py-5 md:border-l md:border-t-0">{r.did}</div>
                </div>
              ))}
            </div>
            {sample ? (
              <Link href={`/case/${sample.id}?play=1`} className="btn btn-secondary mt-5">
                Watch this investigation
              </Link>
            ) : null}
          </section>
        ) : null}

        <section id="cases" className="mt-24 scroll-mt-6" aria-labelledby="cases-heading">
          <h2 id="cases-heading" className="font-display text-h2">
            Recorded investigations
          </h2>
          <p className="prose-measure mt-2 text-graphite">Each one starts playing straight away. You can run the agents live from the same page.</p>
          <div className="mt-6">
            <PresetTable rows={rows} />
          </div>
        </section>

        <section className="mt-24" aria-labelledby="who-heading">
          <h2 id="who-heading" className="font-display text-h2">
            Who it&apos;s for
          </h2>
          <p className="prose-measure mt-2 text-h3 font-normal text-graphite">
            Answering &ldquo;did the recall fix hold?&rdquo; by hand means reading hundreds of owner complaints and matching them against recall dates. Autellio.ai does it for any car in about a minute, and shows its sources.
          </p>
          <ul className="mt-6 grid gap-8 md:grid-cols-3">
            {AUDIENCE.map((a) => (
              <li key={a.who} className="border-t-2 border-ink pt-4">
                <h3 className="font-medium">{a.who}</h3>
                <p className="mt-2 font-display text-h3 font-normal text-graphite">&ldquo;{a.asks}&rdquo;</p>
                <p className="mt-2 text-small">{a.gets}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter dataSnapshotDate={dataDate} />
    </>
  );
}
