import Link from "next/link";
import { notFound } from "next/navigation";
import { QuickCheckView } from "@/components/QuickCheckView";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { quickCheck } from "@/lib/client/quickCheck";
import { familyVehicles, listSnapshotVehicles, loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import type { VehicleData } from "@/lib/defectMath/types";
import { Term } from "@/components/Term";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";

// Cache Components: every bundled car is prerendered; unknown keys get notFound().
export function generateStaticParams() {
  return listSnapshotVehicles().map((c) => ({ vehicle: c.key }));
}

export async function generateMetadata({ params }: { params: Promise<{ vehicle: string }> }) {
  const { vehicle } = await params;
  const entry = listSnapshotVehicles().find((c) => c.key === vehicle);
  if (!entry) return { title: "Car not found — Autellio.ai" };
  const base = loadVehicle(entry.vehicle);
  return { title: base ? `${quickCheck(vehicle, base, []).vehicle}, quick check — Autellio.ai` : "Quick check — Autellio.ai" };
}

export default async function QuickCheckPage({ params }: { params: Promise<{ vehicle: string }> }) {
  const { vehicle } = await params;
  const entry = listSnapshotVehicles().find((c) => c.key === vehicle);
  if (!entry) notFound();
  const base = loadVehicle(entry.vehicle);
  if (!base) notFound();
  const others = familyVehicles(entry.vehicle)
    .slice(1)
    .map(loadVehicle)
    .filter((d): d is VehicleData => d !== null);
  const report = quickCheck(vehicle, base, others);
  const v = entry.vehicle;
  const preset = loadPresets().find((p) => p.vehicle.make === v.make && p.vehicle.model === v.model && p.vehicle.modelYear === v.modelYear) ?? null;
  const date = snapshotDate(v);

  return (
    <>
      <SiteHeader />
      <div className="border-b border-rule bg-sheet">
        <div className="mx-auto max-w-[1280px] px-4 pb-5 pt-5 sm:px-8">
          <Link href="/check" className="text-small text-chassis underline-offset-2 hover:underline">
            Check another car
          </Link>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div className="min-w-0">
              <h1 className="font-display text-h1 tracking-[-0.01em] sm:text-[2.5rem] sm:leading-[2.75rem]">
                {report.vehicle}, <span className="text-graphite">quick check</span>
              </h1>
              <p className="prose-measure mt-1 text-h3 font-normal text-graphite">
                Free and instant: code answers the same three questions for every part of this car
                {report.comparedWith.length ? `, compared with ${report.comparedWith.length} related car${report.comparedWith.length === 1 ? "" : "s"}` : ""}. No AI is used here.
              </p>
            </div>
            <p className="tnum text-small text-graphite" title={report.comparedWith.join(", ")}>
              <Term term="NHTSA">NHTSA</Term> data snapshot {date}
            </p>
          </div>
        </div>
      </div>
      <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-8">
        <QuickCheckView
          report={report}
          carKey={entry.key}
          defaultGroup={preset?.focusComponent ?? null}
          preset={preset ? { id: preset.id, group: preset.focusComponent, name: COMPONENT_GROUP_NAMES[preset.focusComponent] } : null}
        />
      </main>
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
