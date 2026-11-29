import Link from "next/link";
import { CarSearch } from "@/components/CarSearch";
import { QuickCarInput } from "@/components/QuickCarInput";
import { PageHeader } from "@/components/PageHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { VerdictChip } from "@/components/VerdictChip";
import { listSnapshotVehicles, loadPresets, snapshotDate } from "@/lib/data/snapshots";
import { storyFor } from "@/lib/data/stories";
import { vehicleLabel } from "@/lib/defectMath/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { vehicleKey } from "@/lib/nhtsa/types";
import { hasValidReplay, loadReplay } from "@/lib/replay/store";

export const metadata = { title: "Check any car — Autellio.ai" };

/**
 * Search any car (DESIGN §6.27): year, make and model from NHTSA's own lists. Bundled cars open their
 * prerendered quick check instantly; any other car is fetched live. The recorded investigations are
 * offered as starting points, never as the list of supported cars.
 */
export default function CheckIndex() {
  const bundled = listSnapshotVehicles();
  const cases = loadPresets()
    .filter((p) => hasValidReplay(p.id))
    .map((p) => {
      const r = loadReplay(p.id);
      return { ...p, verdict: r.ok ? r.replay.caseFile.verdict.level : null };
    });
  const date = bundled[0] ? snapshotDate(bundled[0].vehicle) : "unknown";

  return (
    <>
      <SiteHeader />
      <PageHeader
        back={{ href: "/", label: "Home" }}
        title="Check any car"
        description="Type a car, or pick it from the lists. You get a free check of every part in seconds, then you can run the AI agents on the part you care about."
      />
      <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-8">
        <section aria-label="Search any car" className="grid gap-6">
          <div className="panel p-5">
            <QuickCarInput bundledKeys={bundled.map((c) => c.key)} autoFocus />
          </div>
          <div>
            <h2 className="text-small font-medium text-graphite">Or pick from NHTSA&apos;s lists</h2>
            <div className="mt-2">
              <CarSearch bundledKeys={bundled.map((c) => c.key)} />
            </div>
          </div>
        </section>

        <section aria-labelledby="start-heading" className="mt-12">
          <h2 id="start-heading" className="font-display text-h2">
            Or start from a recorded investigation
          </h2>
          <p className="prose-measure mt-1 text-graphite">These ran the full agent investigation and were recorded, so they play instantly and cost nothing.</p>
          <ul className="mt-4 grid gap-4 md:grid-cols-3">
            {cases.map((c) => (
              <li key={c.id} className="panel flex flex-col gap-3 p-5">
                <div>
                  <p className="font-display text-h3 font-semibold">{vehicleLabel(c.vehicle)}</p>
                  <p className="text-small text-graphite">{COMPONENT_GROUP_NAMES[c.focusComponent]}</p>
                </div>
                <p className="text-graphite">{storyFor(c.story)}</p>
                <div className="self-start">
                  <VerdictChip level={c.verdict} />
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Link href={`/case/${c.id}?play=1`} className="btn btn-secondary btn-sm">
                    Watch the investigation
                  </Link>
                  <Link href={`/check/${vehicleKey(c.vehicle)}`} className="btn btn-quiet btn-sm">
                    Quick check
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
