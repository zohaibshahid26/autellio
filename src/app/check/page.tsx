import Link from "next/link";
import { CarPicker, type PickerCar } from "@/components/CarPicker";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { listSnapshotVehicles, snapshotDate } from "@/lib/data/snapshots";
import { vehicleLabel } from "@/lib/defectMath/types";

export const metadata = { title: "Check a car — Autellio" };

/** Display make and model from the shared label, so "CR-V" and "CX-30" keep their casing. */
function pickerCar(key: string, v: { make: string; model: string; modelYear: number }): PickerCar {
  const [, make, ...model] = vehicleLabel(v).split(" ");
  return { key, make, model: model.join(" "), year: v.modelYear };
}

export default function CheckIndex() {
  const list = listSnapshotVehicles();
  const cars = list.map((c) => pickerCar(c.key, c.vehicle));
  const date = list[0] ? snapshotDate(list[0].vehicle) : "unknown";
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-[1280px] px-4 pb-18 pt-12 sm:px-8">
        <h1 className="font-display text-display tracking-[-0.01em]">Check a car</h1>
        <p className="prose-measure mt-4 text-h3 font-normal text-graphite">Free and instant. Code answers three questions from public NHTSA data.</p>

        <section aria-label="Pick a car" className="hairline-shadow mt-8 rounded-[4px] border border-rule bg-sheet p-6">
          <CarPicker cars={cars} />
          <p className="mt-3 text-small text-graphite">We have data for {cars.length} cars so far. The agents&apos; full investigations are recorded for three of them.</p>
        </section>

        <section aria-labelledby="all-cars" className="mt-12">
          <h2 id="all-cars" className="font-display text-h2">
            All cars with data
          </h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {cars.map((c) => (
              <li key={c.key}>
                <Link
                  href={`/check/${c.key}`}
                  className="flex items-center justify-between rounded-[4px] border border-rule bg-sheet px-4 py-3 transition-colors duration-100 hover:bg-chassis-tint"
                >
                  <span>
                    {c.year} {c.make} {c.model}
                  </span>
                  <span className="text-small text-chassis">Check</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
