"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { groupFromSlug } from "@/lib/client/partSlug";
import { vehicleLabel } from "@/lib/defectMath/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { CaseWorkspace } from "./case/CaseWorkspace";
import { carQuery } from "./LiveQuickCheck";

const NAME = /^[A-Z0-9 -]{2,30}$/;

/**
 * A live agent investigation of any searched car and part (DESIGN §6.27): the case workspace, live-only.
 * The server fetches the car's NHTSA data when the run starts; the evidence drawer reads the same data.
 */
export function LiveInvestigate() {
  const q = useSearchParams();
  const make = (q.get("make") ?? "").toUpperCase();
  const model = (q.get("model") ?? "").toUpperCase();
  const modelYear = Number(q.get("year"));
  const group = groupFromSlug(q.get("part") ?? "");
  const valid = NAME.test(make) && NAME.test(model) && Number.isInteger(modelYear) && modelYear >= 1995 && group !== null && group !== "OTHER";

  if (!valid || !group) {
    return (
      <main className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-8">
        <div className="panel p-6">
          <p className="font-display text-h3 font-semibold">That car or part isn&apos;t one we can investigate.</p>
          <Link href="/check" className="btn btn-primary mt-4">
            Pick a car
          </Link>
        </div>
      </main>
    );
  }
  const vehicle = { make, model, modelYear };
  const query = carQuery(vehicle);
  const name = COMPONENT_GROUP_NAMES[group];
  return (
    <CaseWorkspace
      presetId="live"
      vehicle={vehicleLabel(vehicle)}
      group={name}
      question={`What do the agents find about the ${name.toLowerCase()}?`}
      dataSnapshotDate="fetched live from NHTSA"
      recordedAt={null}
      recordedCostUsd={null}
      recorded={false}
      liveBody={{ make, model, modelYear, focusComponent: group, mode: "live" }}
      evidenceKey={`live?${query}`}
      back={{ href: `/car?${query}`, label: "Back to the quick check" }}
    />
  );
}
