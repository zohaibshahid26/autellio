// Synthetic fixture builders for defectMath tests ("synthetic": true). No real data.
import type { ComponentGroup } from "@/lib/ingest/components";
import { addDays } from "@/lib/ingest/dates";
import type { CleanComplaint, CleanRecall } from "@/lib/ingest/types";
import type { VehicleData } from "@/lib/defectMath/types";

let odiSeq = 10_000_000;

export function complaint(filedDate: string | null, groups: ComponentGroup[] = ["FUEL"], extra: Partial<CleanComplaint> = {}): CleanComplaint {
  odiSeq++;
  return {
    odi: String(odiSeq),
    groups,
    labels: [],
    crash: false,
    fire: false,
    injuries: 0,
    deaths: 0,
    incidentDate: filedDate,
    filedDate,
    narrative: "Synthetic narrative.",
    ...extra,
  };
}

export function recall(campaign: string, reportReceivedDate: string | null, groups: ComponentGroup[] = ["FUEL"]): CleanRecall {
  return {
    campaign,
    groups,
    componentPath: "SYNTHETIC",
    reportReceivedDate,
    summary: "",
    consequence: "",
    remedy: "",
    parkIt: false,
    parkOutSide: false,
    overTheAirUpdate: false,
  };
}

export function vehicle(modelYear: number, complaints: CleanComplaint[], recalls: CleanRecall[] = [], model = "ESCAPE"): VehicleData {
  return { vehicle: { make: "FORD", model, modelYear }, complaints, recalls };
}

/** n complaints filed every `stepDays` days starting at `start`. */
export function series(n: number, start: string, stepDays: number, groups: ComponentGroup[] = ["FUEL"]): CleanComplaint[] {
  return Array.from({ length: n }, (_, i) => complaint(addDays(start, i * stepDays), groups));
}
