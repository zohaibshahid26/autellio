import Link from "next/link";
import { PresetTable, type PresetRow } from "@/components/PresetTable";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { VerdictTag } from "@/components/VerdictTag";
import { complaintsInGroup, recallsInGroup } from "@/lib/defectMath/incidents";
import { vehicleLabel } from "@/lib/defectMath/types";
import { loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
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

/** The run, in order (ARCHITECTURE §3), as the routing sheet shows it. */
const FLOW: { actor: "Investigator" | "Reader" | "Code" | "Skeptic"; step: string; detail: string }[] = [
  { actor: "Investigator", step: "Plans the case", detail: "Picks the focus and what to test." },
  { actor: "Reader", step: "Reads complaints", detail: "Tags owner reports; quotes checked word for word." },
  { actor: "Code", step: "Runs the checks", detail: "Coverage, after the fix, signal shape." },
  { actor: "Investigator", step: "Chooses what to check next", detail: "Picks nearby years or sister vehicles." },
  { actor: "Investigator", step: "Writes a cited brief", detail: "Gates drop uncited or invented claims." },
  { actor: "Skeptic", step: "Challenges it", detail: "Objects without seeing the investigator's reasoning." },
  { actor: "Code", step: "Sets the verdict", detail: "Objections can lower it, never raise it." },
];
const ACTOR_RULE = { Investigator: "border-ink", Reader: "border-graphite", Code: "border-rule", Skeptic: "border-redpencil" };

const TONE_TEXT = { concern: "text-amber-ink", ok: "", unknown: "text-graphite" } as const;
const TONE_GLYPH = { concern: "▲", ok: "○", unknown: "–" } as const;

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
  const lowered = cf ? cf.skeptic.objections.filter((o) => cf.verdict.downgradedBy.includes(o.id)).length : 0;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-[1280px] px-4 pb-18 pt-12 sm:px-8">
        {/* Hero: the question, who asks it, and a real result. */}
        <section className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_440px]">
          <div className="pt-4">
            <h1 className="font-display text-display tracking-[-0.01em]">
              Did the recall
              <br />
              fix hold?
            </h1>
            <p className="prose-measure mt-6 text-h3 font-normal text-graphite">
              Three agents investigate public vehicle <Term term="complaint">complaints</Term>, and code backs every number.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              {sample ? (
                <Link
                  href={`/case/${sample.id}?play=1`}
                  className="hit-control inline-flex items-center rounded-[6px] bg-chassis px-5 py-2.5 font-medium text-white transition-colors duration-100 hover:bg-[color-mix(in_srgb,var(--color-chassis)_86%,black)]"
                >
                  Watch an investigation
                </Link>
              ) : null}
              <Link href="/check" className="text-chassis underline-offset-2 hover:underline">
                Check a car for free
              </Link>
            </div>
            <p className="mt-3 text-small text-graphite">A recorded run, about 30 seconds. Free, no sign-in.</p>
          </div>

          {cf ? (
            <figure className="hairline-shadow rounded-[4px] border border-rule bg-sheet">
              <div className="p-6 pb-5">
                <VerdictTag
                  id="hero"
                  level={cf.verdict.level}
                  vehicle={vehicleLabel(cf.vehicle)}
                  group={COMPONENT_GROUP_NAMES[cf.focusComponent]}
                  downgradedBy={cf.verdict.downgradedBy}
                />
                <p className="prose-measure mt-4 text-small">{cf.buyerSummary}</p>
              </div>
              <dl className="grid grid-cols-2 border-t border-rule text-small">
                {plainAnswers(cf).map((a, i) => (
                  <div key={a.check} className={`border-rule px-6 py-3 ${i % 2 === 1 ? "border-l" : ""} ${i >= 2 ? "border-t" : ""}`}>
                    <dt className="text-graphite">{a.question}</dt>
                    <dd className={`font-medium ${TONE_TEXT[a.tone]}`}>
                      {TONE_GLYPH[a.tone]} {a.answer}
                    </dd>
                  </div>
                ))}
                <div className="border-l border-t border-rule px-6 py-3">
                  <dt className="text-graphite">Second opinion</dt>
                  <dd className="font-medium text-redpencil">
                    {cf.skeptic.objections.length} doubt{cf.skeptic.objections.length === 1 ? "" : "s"} raised
                  </dd>
                  <dd className="text-graphite">{lowered > 0 ? `${lowered} lowered the verdict` : "None lowered the verdict"}</dd>
                </div>
              </dl>
              <figcaption className="border-t border-rule px-6 py-3 text-small text-graphite">
                A real recorded result. Data snapshot {dataDate}.
              </figcaption>
            </figure>
          ) : null}
        </section>

        {/* Who it is for, and the decision it supports. */}
        <section className="mt-20" aria-labelledby="who-heading">
          <h2 id="who-heading" className="font-display text-h2">
            Who uses the answer
          </h2>
          <div className="mt-6 overflow-x-auto rounded-[4px] border border-rule bg-sheet">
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

        <section id="cases" className="mt-20 scroll-mt-6" aria-labelledby="cases-heading">
          <h2 id="cases-heading" className="font-display text-h2">
            Open a case
          </h2>
          <p className="mt-2 text-graphite">Recorded runs replay at no cost. Counts cover one model year and component.</p>
          <div className="mt-6">
            <PresetTable rows={rows} />
          </div>
        </section>

        {/* The agent team, in the order a run executes. */}
        <section id="how-it-works" className="mt-20 scroll-mt-6" aria-labelledby="how-heading">
          <h2 id="how-heading" className="font-display text-h2">
            How an investigation runs
          </h2>
          <p className="prose-measure mt-2 text-graphite">Three agents hand work to each other. Code checks every handoff.</p>
          <ol className="mt-6 grid overflow-hidden rounded-[4px] border border-rule bg-sheet sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {FLOW.map((f, i) => (
              <li key={i} className="border-b border-rule px-4 py-4 last:border-b-0 sm:border-r xl:border-b-0 xl:last:border-r-0">
                <div className={`border-l-[3px] pl-3 ${ACTOR_RULE[f.actor]}`}>
                  <p className="flex items-baseline gap-2 text-small text-graphite">
                    <span className="tnum">{i + 1}</span>
                    {f.actor}
                  </p>
                  <p className="mt-1 font-medium">{f.step}</p>
                  <p className="mt-1 text-small text-graphite">{f.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-20 grid gap-x-12 gap-y-8 md:grid-cols-2 lg:grid-cols-4" aria-labelledby="trust-heading">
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
