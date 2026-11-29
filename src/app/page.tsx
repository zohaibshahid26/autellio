import Link from "next/link";
import { PresetTable, type PresetRow } from "@/components/PresetTable";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroDemo } from "@/components/HeroDemo";
import { HowItWorks, type Stage } from "@/components/HowItWorks";
import { complaintsInGroup, recallsInGroup } from "@/lib/defectMath/incidents";
import { vehicleLabel } from "@/lib/defectMath/types";
import { listSnapshotVehicles, loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { dataTotals, demoTimeline } from "@/lib/client/demo";
import { STEPS, initialRunView, keyMoments, reduceRun } from "@/lib/client/runView";
import { relabelForReplay } from "@/lib/replay/player";
import { Term } from "@/components/Term";
import { plainAnswers } from "@/lib/client/plainAnswers";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { hasValidReplay, loadReplay } from "@/lib/replay/store";

/** The question each preset was chosen to answer (SPEC §9). Plain words, no numbers: numbers come from code. */
const STORY: Record<string, string> = {
  "after-the-fix": "Do complaints keep arriving after the recall remedy?",
  "recall-coverage": "Do complaints sit where no recall reaches?",
  control: "A quiet vehicle, to show the app says so when evidence is thin.",
};

/** Who uses the answer and for which decision (SPEC §3). */
const AUDIENCE = [
  {
    who: "Risk analysts",
    where: "Marketplaces, lenders, insurers, warranty providers",
    question: "Does this model year need disclosure, inspection, or a price adjustment?",
    gets: "A verdict, a plain-English summary, and the checks behind it.",
  },
  {
    who: "Field quality engineers",
    where: "Carmakers and their suppliers",
    question: "Did a recall miss vehicles, and did the remedy hold?",
    gets: "The evidence ledger, timeline, and recall coverage across vehicles.",
  },
  {
    who: "Car buyers",
    where: "Customers of the businesses above",
    question: "Is this car's known problem actually fixed?",
    gets: "One sentence they can act on before buying.",
  },
];

/** What each stage does, in plain words. Titles and actors come from the run's own step list. */
const STAGE_TEXT: { states: string[]; what: string; moment: string[] }[] = [
  { states: ["S4"], what: "The investigator reads the overview and picks the part to focus on and the ideas to test.", moment: ["plan"] },
  { states: ["S5"], what: "The reader tags owner complaints. Every quote must match the complaint word for word, or code drops it.", moment: ["read"] },
  { states: ["S6"], what: "Code answers three questions: does a recall cover it, did the fix work, and is it lasting or a burst.", moment: [] },
  { states: ["S7", "S8"], what: "The investigator picks neighboring years and sister cars to compare, from a list code builds.", moment: ["pivot"] },
  { states: ["S9", "S10"], what: "The investigator writes findings that cite evidence. Code removes any finding it can't back up.", moment: ["gates"] },
  { states: ["S11", "S12", "S13"], what: "A separate agent challenges the findings without seeing how they were made. The findings get revised once.", moment: ["skeptic", "revise"] },
  { states: ["S14"], what: "Code sets the verdict from the evidence. Doubts can lower it, never raise it.", moment: ["verdict"] },
];


export default function Home() {
  // Only presets with a valid recorded replay are shown (DESIGN §6.1: never shown broken).
  const presets = loadPresets().filter((p) => hasValidReplay(p.id));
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
      story: STORY[p.story] ?? "",
    };
  });
  const sample = presets[0];
  const sampleReplay = sample ? loadReplay(sample.id) : null;
  const cf = sampleReplay?.ok ? sampleReplay.replay.caseFile : null;
  const dataDate = sample ? snapshotDate(sample.vehicle) : "unknown";
  // Proof line: totals over every bundled car, computed from the snapshots.
  const totals = dataTotals(
    listSnapshotVehicles()
      .map((c) => loadVehicle(c.vehicle))
      .filter((d) => d !== null)
      .map((d) => ({ complaints: d.complaints.length, recalls: d.recalls.length })),
  );
  // Demo and stepper: both come from the recorded run of the first case.
  const events = sampleReplay?.ok ? sampleReplay.replay.events.map(relabelForReplay) : [];
  const demo = events.length ? demoTimeline(events) : null;
  const moments = keyMoments(events.reduce(reduceRun, initialRunView()));
  const stages: Stage[] = STAGE_TEXT.map((st) => {
    const first = STEPS.find((x) => x.state === st.states[0])!;
    const example =
      st.states[0] === "S6" && cf
        ? plainAnswers(cf).map((a) => `${a.question} ${a.answer}.`)
        : moments.filter((m) => st.moment.includes(m.key)).map((m) => m.text);
    return { title: first.name, actor: first.actor, what: st.what, example: example.length ? example : ["This stage didn't run in this case."] };
  });

  return (
    <>
      <SiteHeader />
      <div className="band-night">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-8 lg:py-20">
        {/* Hero: the question, two actions, and a live replay of a real investigation. */}
        <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
          <div>
            <h1 className="font-display text-display tracking-[-0.02em] text-white">
              Did the recall
              <br />
              fix hold?
            </h1>
            <p className="prose-measure mt-6 text-h3 font-normal text-night-muted">
              Three agents investigate public vehicle <Term term="complaint">complaints</Term>, and code backs every number.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {sample ? (
                <Link
                  href={`/case/${sample.id}?play=1`}
                  className="btn btn-primary btn-lg"
                >
                  Watch the agents investigate
                </Link>
              ) : null}
              <Link
                href="/check"
                className="btn btn-on-dark btn-lg"
              >
                Check a car for free
              </Link>
            </div>
            <p className="prose-measure mt-6 text-small text-night-muted">
              Built on {totals.complaints.toLocaleString("en-US")} public owner complaints and {totals.recalls.toLocaleString("en-US")} recalls across {totals.cars}{" "}
              cars from <Term term="NHTSA">NHTSA</Term>. No sign-in, and watching costs nothing.
            </p>
          </div>
          {sample && demo && cf ? <HeroDemo timeline={demo} vehicle={vehicleLabel(cf.vehicle)} group={COMPONENT_GROUP_NAMES[cf.focusComponent]} presetId={sample.id} /> : null}
        </section>
        </div>
      </div>
      <main className="mx-auto w-full max-w-[1280px] px-4 pb-24 pt-4 sm:px-8">
        {/* The stages of a run, in order, with what really happened in a recorded case. */}
        <section id="how-it-works" className="mt-16 scroll-mt-6" aria-labelledby="how-heading">
          <h2 id="how-heading" className="font-display text-h2">
            How an investigation runs
          </h2>
          <p className="prose-measure mt-2 text-graphite">Three agents hand work to each other, and code checks every handoff. Step through a real run.</p>
          <div className="mt-6">{cf ? <HowItWorks stages={stages} caseLabel={`${vehicleLabel(cf.vehicle)} ${COMPONENT_GROUP_NAMES[cf.focusComponent].toLowerCase()}`} /> : null}</div>
        </section>

        {/* Who it is for, and the decision it supports. */}
        <section className="mt-24" aria-labelledby="who-heading">
          <h2 id="who-heading" className="font-display text-h2">
            Who uses the answer
          </h2>
          <div className="mt-6 overflow-x-auto rounded-[10px] border border-rule bg-sheet">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <caption className="sr-only">Who uses Autellio and for which decision</caption>
              <thead>
                <tr className="border-b border-rule text-small text-graphite">
                  <th scope="col" className="w-[26%] px-5 py-3 font-medium">Who</th>
                  <th scope="col" className="w-[38%] px-5 py-3 font-medium">The question they ask</th>
                  <th scope="col" className="px-5 py-3 font-medium">What Autellio gives them</th>
                </tr>
              </thead>
              <tbody>
                {AUDIENCE.map((a) => (
                  <tr key={a.who} className="border-b border-rule align-top last:border-b-0">
                    <th scope="row" className="px-5 py-4 text-left font-normal">
                      <span className="block font-medium">{a.who}</span>
                      <span className="block text-small text-graphite">{a.where}</span>
                    </th>
                    <td className="px-5 py-4">{a.question}</td>
                    <td className="px-5 py-4 text-graphite">{a.gets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="cases" className="mt-24 scroll-mt-6" aria-labelledby="cases-heading">
          <h2 id="cases-heading" className="font-display text-h2">
            Open a case
          </h2>
          <p className="mt-2 text-graphite">Recorded runs replay at no cost. Counts cover one model year and component.</p>
          <div className="mt-6">
            <PresetTable rows={rows} />
          </div>
        </section>

        <section className="mt-24 grid gap-x-12 gap-y-8 md:grid-cols-2 lg:grid-cols-4" aria-labelledby="trust-heading">
          <h2 id="trust-heading" className="font-display text-h2 md:col-span-2 lg:col-span-4">
            Why trust it
          </h2>
          <div>
            <h3 className="text-h3 font-medium">Code does every count</h3>
            <p className="mt-2 text-graphite">Tested code computes every number. Models never do arithmetic.</p>
          </div>
          <div>
            <h3 className="text-h3 font-medium">Every claim is cited</h3>
            <p className="mt-2 text-graphite">Each claim traces to NHTSA records. Uncited claims are removed.</p>
          </div>
          <div>
            <h3 className="text-h3 font-medium">The Skeptic can only lower it</h3>
            <p className="mt-2 text-graphite">An independent agent challenges every brief.</p>
          </div>
          <div>
            <h3 className="text-h3 font-medium">Limits are stated</h3>
            <p className="mt-2 text-graphite">Complaints are unverified, and counts are not rates.</p>
          </div>
        </section>
      </main>
      <SiteFooter dataSnapshotDate={dataDate} />
    </>
  );
}
