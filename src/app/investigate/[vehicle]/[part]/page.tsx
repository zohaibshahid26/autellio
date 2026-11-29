import { notFound } from "next/navigation";
import { CaseWorkspace } from "@/components/case/CaseWorkspace";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { listSnapshotVehicles, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { complaintsInGroup } from "@/lib/defectMath/incidents";
import { vehicleLabel } from "@/lib/defectMath/types";
import { COMPONENT_GROUPS, COMPONENT_GROUP_NAMES, type ComponentGroup } from "@/lib/ingest/components";
import { groupFromSlug, partSlug } from "@/lib/client/partSlug";
import type { VehicleRef } from "@/lib/nhtsa/types";

/** The parts of a car worth investigating: any with complaints, except the catch-all "other". */
function partsOf(v: VehicleRef): ComponentGroup[] {
  const data = loadVehicle(v);
  if (!data) return [];
  return COMPONENT_GROUPS.filter((g) => g !== "OTHER" && complaintsInGroup(data.complaints, g).length > 0);
}

function resolve(vehicleKey: string, slug: string) {
  const entry = listSnapshotVehicles().find((c) => c.key === vehicleKey);
  const group = groupFromSlug(slug);
  if (!entry || !group || !partsOf(entry.vehicle).includes(group)) return null;
  return { key: entry.key, vehicle: entry.vehicle, group };
}

// Cache Components: one prerendered page per bundled car and part with complaints; anything else is notFound().
export function generateStaticParams() {
  return listSnapshotVehicles().flatMap((c) => partsOf(c.vehicle).map((g) => ({ vehicle: c.key, part: partSlug(g) })));
}

export async function generateMetadata({ params }: { params: Promise<{ vehicle: string; part: string }> }) {
  const { vehicle, part } = await params;
  const r = resolve(vehicle, part);
  return { title: r ? `${vehicleLabel(r.vehicle)}, ${COMPONENT_GROUP_NAMES[r.group].toLowerCase()}: live investigation — Autellio.ai` : "Not found — Autellio.ai" };
}

/**
 * A live agent investigation of any bundled car and part (DESIGN §6.26). The same case page, live-only:
 * there is no recorded run, so the visitor presses Run and watches the real agents work.
 */
export default async function InvestigatePage({ params }: { params: Promise<{ vehicle: string; part: string }> }) {
  const { vehicle, part } = await params;
  const r = resolve(vehicle, part);
  if (!r) notFound();
  const date = snapshotDate(r.vehicle);
  const name = COMPONENT_GROUP_NAMES[r.group];
  return (
    <>
      <SiteHeader />
      <CaseWorkspace
        presetId={r.key}
        vehicle={vehicleLabel(r.vehicle)}
        group={name}
        question={`What do the agents find about the ${name.toLowerCase()}?`}
        dataSnapshotDate={date}
        recordedAt={null}
        recordedCostUsd={null}
        recorded={false}
        liveBody={{ make: r.vehicle.make, model: r.vehicle.model, modelYear: r.vehicle.modelYear, focusComponent: r.group, mode: "live" }}
        evidenceKey={r.key}
        back={{ href: `/check/${r.key}`, label: "Back to the quick check" }}
      />
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
