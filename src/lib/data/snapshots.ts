/**
 * Server-side loader for bundled data (ARCHITECTURE §6): redacted NHTSA
 * snapshots, presets, and curated siblings under `data/`. Read-only; results are
 * cached per instance. Used by route handlers and local scripts, never by
 * client components.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { SiblingPair } from "../defectMath/menu";
import type { VehicleData } from "../defectMath/types";
import { isComponentGroup, type ComponentGroup } from "../ingest/components";
import type { Snapshot } from "../ingest/types";
import { vehicleKey, type VehicleRef } from "../nhtsa/types";

const DATA_DIR = join(process.cwd(), "data");

export interface Preset {
  id: string;
  vehicle: VehicleRef;
  focusComponent: ComponentGroup;
  story: string;
  control: boolean;
}

const snapshotCache = new Map<string, Snapshot | null>();

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function loadSnapshot(v: VehicleRef): Snapshot | null {
  const key = vehicleKey(v);
  if (!snapshotCache.has(key)) {
    const path = join(DATA_DIR, "snapshots", `${key}.json`);
    snapshotCache.set(key, existsSync(path) ? readJson<Snapshot>(path) : null);
  }
  return snapshotCache.get(key) ?? null;
}

export function loadVehicle(v: VehicleRef): VehicleData | null {
  const s = loadSnapshot(v);
  return s ? { vehicle: s.vehicle, complaints: s.complaints, recalls: s.recalls } : null;
}

export function hasVehicle(v: VehicleRef): boolean {
  return loadSnapshot(v) !== null;
}

let presetCache: Preset[] | null = null;
export function loadPresets(): Preset[] {
  presetCache ??= readJson<{ presets: Preset[] }>(join(DATA_DIR, "presets.json")).presets.filter((p) =>
    isComponentGroup(p.focusComponent),
  );
  return presetCache;
}

export function findPreset(id: string): Preset | null {
  return loadPresets().find((p) => p.id === id) ?? null;
}

let siblingCache: SiblingPair[] | null = null;
export function loadSiblings(): SiblingPair[] {
  siblingCache ??= readJson<{ pairs: SiblingPair[] }>(join(DATA_DIR, "siblings.json")).pairs;
  return siblingCache;
}

/** Vehicles in a preset's family that have snapshots: base, ±1/±2 years, curated siblings. */
export function familyVehicles(base: VehicleRef): VehicleRef[] {
  const out: VehicleRef[] = [base];
  for (const d of [-2, -1, 1, 2]) {
    const v = { ...base, modelYear: base.modelYear + d };
    if (hasVehicle(v)) out.push(v);
  }
  for (const p of loadSiblings()) {
    const other =
      p.base.make === base.make && p.base.model === base.model
        ? p.sibling
        : p.sibling.make === base.make && p.sibling.model === base.model
          ? p.base
          : null;
    if (other) {
      const v = { make: other.make, model: other.model, modelYear: base.modelYear };
      if (hasVehicle(v)) out.push(v);
    }
  }
  return out;
}

/** The data snapshot date shown in the UI: the snapshot's fetch date (ISO day). */
export function snapshotDate(v: VehicleRef): string {
  return loadSnapshot(v)?.fetchedAt.slice(0, 10) ?? "unknown";
}

/** Every vehicle with a bundled snapshot, keyed by its file name (e.g. FORD_ESCAPE_2022), sorted by make, model, year. */
export function listSnapshotVehicles(): { key: string; vehicle: VehicleRef }[] {
  const dir = join(DATA_DIR, "snapshots");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5))
    .map((key) => {
      const s = readJson<Snapshot>(join(dir, `${key}.json`));
      return { key, vehicle: s.vehicle };
    })
    .sort((a, b) => a.vehicle.make.localeCompare(b.vehicle.make) || a.vehicle.model.localeCompare(b.vehicle.model) || a.vehicle.modelYear - b.vehicle.modelYear);
}

/** A bundled car by its snapshot key, or null. Only keys that list as snapshots resolve (no path input). */
let vehicleIndex: { key: string; vehicle: VehicleRef }[] | null = null;
export function findVehicleByKey(key: string): VehicleRef | null {
  vehicleIndex ??= listSnapshotVehicles();
  return vehicleIndex.find((v) => v.key === key)?.vehicle ?? null;
}
