import Link from "next/link";
import { PresetTable, type PresetRow } from "@/components/PresetTable";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroDemo } from "@/components/HeroDemo";
import { Term } from "@/components/Term";
import { VerdictChip } from "@/components/VerdictChip";
import { complaintsInGroup, recallsInGroup } from "@/lib/defectMath/incidents";
import { vehicleLabel } from "@/lib/defectMath/types";
import { listSnapshotVehicles, loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { storyFor } from "@/lib/data/stories";
import { dataTotals, demoTimeline } from "@/lib/client/demo";
import { initialRunView, keyMoments, reduceRun, type ActorLabel } from "@/lib/client/runView";
import { DOUBT, DOUBT_KIND, plainAnswers } from "@/lib/client/plainAnswers";
import { relabelForReplay } from "@/lib/replay/player";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { hasValidReplay, loadReplay } from "@/lib/replay/store";

/** Who uses the answer, and for which decision (SPEC §3), in plain words. */
const AUDIENCE = [
  { who: "Car marketplaces, lenders and insurers", asks: "Does this car need an inspection, a warning to the buyer, or a different price?" },
  { who: "Quality teams at carmakers and suppliers", asks: "Did a recall miss some cars, and did the fix really work?" },
  { who: "People buying a used car", asks: "Is this car's known problem actually fixed?" },
];

const RULE: Record<ActorLabel, string> = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-field", Skeptic: "border-redpencil" };
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const;
const money = (usd: number) => `$${usd.toFixed(2)}`;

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
  const sampleReplay = replays[0] ?? null;
  const cf = sampleReplay?.caseFile ?? null;
  const dataDate = sample ? snapshotDate(sample.vehicle) : "unknown";

  // Every fact on this page is computed: from the bundled snapshots, or from the recorded runs.
  const totals = dataTotals(
    listSnapshotVehicles()
      .map((c) => loadVehicle(c.vehicle))
      .filter((d) => d !== null)
      .map((d) => ({ complaints: d.complaints.length, recalls: d.recalls.length })),
  );
  const costs = replays.map((r) => r.recordedCostUsd).filter((c): c is number => typeof c === "number" && c > 0);
  const avgCost = costs.length ? costs.reduce((a, c) => a + c, 0) / costs.length : null;
  const secs = replays.map((r) => (r.events.at(-1)?.t ?? 0) / 1000).filter((s) => s > 0);
  const avgSecs = secs.length ? Math.round(secs.reduce((a, s) => a + s, 0) / secs.length) : null;

  // The hero demo and the evidence trail both come from the first case's recorded run.
  const events = sampleReplay ? sampleReplay.events.map(relabelForReplay) : [];
  const demo = events.length ? demoTimeline(events) : null;
  const moments = keyMoments(events.reduce(reduceRun, initialRunView()));
  const momentText = (key: string) => moments.find((m) => m.key === key)?.text ?? null;
  const messages = demo ? Object.values(demo.counts).reduce((a, n) => a + n, 0) : 0;
  const quote = cf?.ledger.find((e) => e.kind === "quote" && typeof e.value === "string") ?? null;
  const quoteOdi = quote?.sources[0]?.id ?? null;
  const quoteCar = quote?.vehicle ? vehicleLabel(quote.vehicle) : null;
  const compared = cf ? cf.vehiclesExamined.slice(1).map(vehicleLabel) : [];
  const lowered = new Set(cf?.verdict.downgradedBy ?? []);
  const doubts = [...(cf?.skeptic.objections ?? [])].sort(
    (a, b) => Number(lowered.has(b.id)) - Number(lowered.has(a.id)) || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );
  const topDoubt = doubts[0] ?? null;

  const trail: { actor: ActorLabel; title: string; body: React.ReactNode }[] = cf
    ? [
        { actor: "Investigator", title: "Made a plan", body: <p>{momentText("plan") ?? "Chose the part to focus on and the ideas to test."}</p> },
        {
          actor: "Reader",
          title: "Read what owners wrote",
          body: (
            <>
              <p>{momentText("read") ?? "Read owner complaints and kept only exact quotes."}</p>
              {quote ? (
                <blockquote className="mt-3 border-l-[3px] border-graphite bg-vellum/70 py-2 pl-4 pr-3">
                  <p className="font-display text-h3 font-normal italic leading-snug">&ldquo;{String(quote.value)}&rdquo;</p>
                  <footer className="mt-1 text-small text-graphite">
                    {quoteCar ? `A ${quoteCar} owner` : "An owner"}
                    {quoteOdi ? `, NHTSA complaint ${quoteOdi}` : ""}. Checked word for word against the complaint.
                  </footer>
                </blockquote>
              ) : null}
            </>
          ),
        },
        {
          actor: "Investigator",
          title: "Picked other cars to compare",
          body: compared.length ? (
            <>
              <p>Chose these from a list code built, to test whether the problem is wider than one car:</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {compared.map((c) => (
                  <li key={c} className="rounded-[4px] border border-rule bg-sheet px-2.5 py-1 text-small">
                    {c}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{momentText("pivot") ?? "Compared the car with related cars."}</p>
          ),
        },
        {
          actor: "Skeptic",
          title: "Gave a second opinion",
          body: (
            <>
              <p>
                Never saw how the findings were made, only the findings and their sources. Raised {cf.skeptic.objections.length}{" "}
                {cf.skeptic.objections.length === 1 ? "doubt" : "doubts"}
                {lowered.size ? `, and ${lowered.size} lowered the answer` : ""}.
              </p>
              {topDoubt ? (
                <p className="mt-2 border-l-[3px] border-redpencil pl-3">
                  <span className="font-medium text-redpencil">
                    {DOUBT[topDoubt.severity].glyph} {DOUBT[topDoubt.severity].word}:
                  </span>{" "}
                  {DOUBT_KIND[(topDoubt as { kind?: string }).kind ?? ""] ?? topDoubt.text}
                </p>
              ) : null}
            </>
          ),
        },
        {
          actor: "Code",
          title: "Gave the answer",
          body: (
            <>
              <p className="flex flex-wrap items-center gap-2">
                <VerdictChip level={cf.verdict.level} />
                {cf.verdict.downgradedBy.length ? <span className="text-small text-graphite">after the second opinion lowered it</span> : null}
              </p>
              <p className="mt-2">{cf.buyerSummary}</p>
            </>
          ),
        },
      ]
    : [];

  return (
    <>
      <SiteHeader />
      <div className="band-night">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-8 lg:py-20">
          {/* Hero: the question, two actions, and a recorded investigation replaying live. */}
          <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
            <div>
              <h1 className="font-display text-display tracking-[-0.02em] text-white">
                Did the recall
                <br />
                fix hold?
              </h1>
              <p className="prose-measure mt-6 text-h3 font-normal text-night-muted">
                Three AI agents read public <Term term="complaint">complaints</Term> and recalls for a car, check each other&apos;s work, and tell you in plain words whether the problem is still there.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                {sample ? (
                  <Link href={`/case/${sample.id}?play=1`} className="btn btn-primary btn-lg">
                    Watch the agents investigate
                  </Link>
                ) : null}
                <Link href="/check" className="btn btn-on-dark btn-lg">
                  Check a car for free
                </Link>
              </div>
              <p className="prose-measure mt-6 text-small text-night-muted">
                Built on {totals.complaints.toLocaleString("en-US")} owner complaints and {totals.recalls.toLocaleString("en-US")} recalls for {totals.cars} cars, from{" "}
                <Term term="NHTSA">NHTSA</Term>. No sign-in.
              </p>
            </div>
            {sample && demo && cf ? (
              <HeroDemo timeline={demo} answers={plainAnswers(cf)} vehicle={vehicleLabel(cf.vehicle)} group={COMPONENT_GROUP_NAMES[cf.focusComponent]} presetId={sample.id} />
            ) : null}
          </section>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1280px] px-4 pb-24 sm:px-8">
        {/* What you can do here: the three functions, each with a real fact and one action. */}
        <section aria-labelledby="ways-heading" className="pt-16">
          <h2 id="ways-heading" className="font-display text-h2">
            Three ways to use it
          </h2>
          <div className="panel mt-6 grid md:grid-cols-3 md:divide-x md:divide-rule">
            <div className="flex flex-col gap-3 border-b border-rule p-6 md:border-b-0">
              <h3 className="font-display text-h3 font-semibold">Watch a recorded investigation</h3>
              <p className="text-graphite">See the agents work step by step on a real case, and read the answer with all its evidence.</p>
              <p className="tnum mt-auto text-small">
                {presets.length} cases{messages ? `, ${messages} messages between the agents in the first` : ""}. Free.
              </p>
              {sample ? (
                <Link href={`/case/${sample.id}?play=1`} className="btn btn-secondary self-start">
                  Watch one now
                </Link>
              ) : null}
            </div>
            <div className="flex flex-col gap-3 border-b border-rule p-6 md:border-b-0">
              <h3 className="font-display text-h3 font-semibold">Run the agents yourself</h3>
              <p className="text-graphite">Start a fresh investigation with the real AI agents, right now. Every step shows as it happens.</p>
              <p className="tnum mt-auto text-small">
                {avgSecs ? `About ${avgSecs} seconds` : "About a minute"}
                {avgCost ? `, about ${money(avgCost)} of AI per run` : ""}, measured on the recorded runs.
              </p>
              {sample ? (
                <Link href={`/case/${sample.id}?mode=live`} className="btn btn-secondary self-start">
                  Run a live investigation
                </Link>
              ) : null}
            </div>
            <div className="flex flex-col gap-3 p-6">
              <h3 className="font-display text-h3 font-semibold">Check any car for free</h3>
              <p className="text-graphite">Pick a car and see, for every part, whether a recall covers it, whether the fix worked, and whether complaints keep coming.</p>
              <p className="tnum mt-auto text-small">{totals.cars} cars, instant. Code only, no AI.</p>
              <Link href="/check" className="btn btn-secondary self-start">
                Check a car
              </Link>
            </div>
          </div>
        </section>

        {/* How it works, told by what each agent really produced in one recorded case. */}
        {cf ? (
          <section id="how-it-works" aria-labelledby="how-heading" className="mt-24 grid scroll-mt-6 gap-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <div className="lg:sticky lg:top-6 lg:self-start">
              <h2 id="how-heading" className="font-display text-h2">
                Inside one real investigation
              </h2>
              <p className="prose-measure mt-3 text-graphite">
                This is what each agent did on the {vehicleLabel(cf.vehicle)} {COMPONENT_GROUP_NAMES[cf.focusComponent].toLowerCase()}, taken straight from the recorded run. Code sits between every step: it counts, checks each claim against its source, and sets the answer.
              </p>
              {sample ? (
                <Link href={`/case/${sample.id}?play=1`} className="btn btn-primary mt-6">
                  Watch this investigation
                </Link>
              ) : null}
            </div>
            <ol className="relative grid gap-0">
              {trail.map((t, i) => (
                <li key={t.title} className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 pb-8 last:pb-0">
                  {i < trail.length - 1 ? <span aria-hidden="true" className="absolute bottom-0 left-[1.0625rem] top-9 w-px bg-rule" /> : null}
                  <span className="tnum relative grid size-9 place-items-center rounded-full border border-rule bg-sheet text-small font-medium">{i + 1}</span>
                  <div className="panel p-5">
                    <p className={`border-l-[3px] pl-2 text-small text-graphite ${RULE[t.actor]}`}>{t.actor}</p>
                    <h3 className="mt-1 font-display text-h3 font-semibold">{t.title}</h3>
                    <div className="prose-measure mt-2">{t.body}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <section id="cases" className="mt-24 scroll-mt-6" aria-labelledby="cases-heading">
          <h2 id="cases-heading" className="font-display text-h2">
            Pick a case to watch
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
          <ul className="mt-6 grid gap-8 md:grid-cols-3">
            {AUDIENCE.map((a) => (
              <li key={a.who} className="border-t-2 border-ink pt-4">
                <h3 className="font-medium">{a.who}</h3>
                <p className="mt-2 font-display text-h3 font-normal text-graphite">&ldquo;{a.asks}&rdquo;</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter dataSnapshotDate={dataDate} />
    </>
  );
}
