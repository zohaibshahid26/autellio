// Shared helpers for local scripts (never bundled into the app).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { VehicleRef } from "../../src/lib/nhtsa/types";

export interface Family {
  id: string;
  control?: boolean;
  base: VehicleRef;
  adjacentYears: number[];
  siblings: VehicleRef[];
  focus: string[];
}

export const ROOT = process.cwd();
export const SNAPSHOT_DIR = join(ROOT, "data", "snapshots");

export function loadFamilies(): Family[] {
  const raw = JSON.parse(readFileSync(join(ROOT, "data", "snapshot-targets.json"), "utf8"));
  return raw.families as Family[];
}

export function familyVehicles(f: Family): VehicleRef[] {
  return [
    f.base,
    ...f.adjacentYears.map((modelYear) => ({ ...f.base, modelYear })),
    ...f.siblings,
  ];
}
