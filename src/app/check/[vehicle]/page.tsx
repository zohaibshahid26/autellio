import Link from "next/link";
import { notFound } from "next/navigation";
import { QuickCheckView } from "@/components/QuickCheckView";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { quickCheck } from "@/lib/client/quickCheck";
import { familyVehicles, listSnapshotVehicles, loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import type { VehicleData } from "@/lib/defectMath/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";

// Cache Components: every bundled car is prerendered; unknown keys get notFound().
export function generateStaticParams() {
  return listSnapshotVehicles().map((c) => ({ vehicle: c.key }));
}

export async function generateMetadata({ params }: { params: Promise<{ vehicle: string }> }) {
  const { vehicle } = await params;
  const entry = listSnapshotVehicles().find((c) => c.key === vehicle);
  if (!entry) return { title: "Car not found — Autellio" };
  const base = loadVehicle(entry.vehicle);
  return { title: base ? `${quickCheck(vehicle, base, []).vehicle}, quick check — Autellio` : "Quick check — Autellio" };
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
          <div className="mt-3 rounded-[10px] border border-ink/70">
            <dl className="grid grid-cols-2 divide-rule md:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] md:divide-x">
              <div className="col-span-2 border-b border-rule px-4 py-3 md:col-span-1 md:border-b-0">
                <dt className="sr-only">Car</dt>
                <dd>
                  <h1 className="font-display text-h1 tracking-[-0.01em]">{report.vehicle}</h1>
                  <p className="text-h3 font-normal text-graphite">Quick check</p>
                </dd>
              </div>
              <div className="min-w-0 px-4 py-3">
                <dt className="text-small text-graphite">How it works</dt>
                <dd className="mt-0.5">Code only, free</dd>
              </div>
              <div className="min-w-0 border-l border-rule px-4 py-3 md:border-l-0">
                <dt className="text-small text-graphite">Data snapshot</dt>
                <dd className="tnum mt-0.5">{date}</dd>
              </div>
              <div className="col-span-2 min-w-0 border-t border-rule px-4 py-3 md:col-span-1 md:border-t-0">
                <dt className="text-small text-graphite">Compared with</dt>
                <dd className="mt-0.5 truncate" title={report.comparedWith.join(", ")}>
                  {report.comparedWith.length ? `${report.comparedWith.length} related car${report.comparedWith.length === 1 ? "" : "s"}` : "No related cars"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
      <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-8">
        <QuickCheckView
          report={report}
          defaultGroup={preset?.focusComponent ?? null}
          preset={preset ? { id: preset.id, group: preset.focusComponent, name: COMPONENT_GROUP_NAMES[preset.focusComponent] } : null}
        />
      </main>
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
