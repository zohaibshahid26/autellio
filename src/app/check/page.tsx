import { CarIndex, type CarRow } from "@/components/CarIndex";
import { PageHeader } from "@/components/PageHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { listSnapshotVehicles, loadPresets, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import { groupOverview } from "@/lib/defectMath/incidents";
import { vehicleLabel } from "@/lib/defectMath/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";

export const metadata = { title: "Check a car — Autellio" };

/** Pattern 1, List / Index: every car with data, searchable, each opening its free quick check. */
export default function CheckIndex() {
  const list = listSnapshotVehicles();
  const presets = loadPresets();
  const rows: CarRow[] = list.flatMap(({ key, vehicle }) => {
    const data = loadVehicle(vehicle);
    if (!data) return [];
    const top = groupOverview(data).find((g) => g.group !== "OTHER" && g.complaints > 0);
    const preset = presets.find((p) => p.vehicle.make === vehicle.make && p.vehicle.model === vehicle.model && p.vehicle.modelYear === vehicle.modelYear);
    return [
      {
        key,
        label: vehicleLabel(vehicle),
        complaints: data.complaints.length,
        recalls: data.recalls.length,
        topPart: top ? COMPONENT_GROUP_NAMES[top.group] : null,
        topPartComplaints: top?.complaints ?? 0,
        recordedCase: preset?.id ?? null,
      },
    ];
  });
  const date = list[0] ? snapshotDate(list[0].vehicle) : "unknown";

  return (
    <>
      <SiteHeader />
      <PageHeader
        back={{ href: "/", label: "Home" }}
        title="Check a car"
        description="Free and instant. Pick a car to see what owners report and whether recalls cover it."
      />
      <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-8">
        <CarIndex rows={rows} />
        <p className="mt-3 text-small text-graphite">
          Counts are all public complaints and recalls for that model year, from NHTSA. A quick check runs code only; the agents&apos; full investigations
          are recorded for {rows.filter((r) => r.recordedCase).length} of these cars.
        </p>
      </main>
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
