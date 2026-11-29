// Shared wiring for the car search and quick-check routes (server only).
import { isCustomVehiclesEnabled } from "@/lib/config";
import type { CarSearchDeps } from "@/lib/api/carSearch";
import { familyVehicles, loadVehicle, snapshotDate } from "@/lib/data/snapshots";
import type { VehicleData } from "@/lib/defectMath/types";
import { liveNhtsa } from "@/lib/nhtsa/live";
import { replayLimiter } from "@/lib/ratelimit";

export const carSearchDeps: CarSearchDeps = {
  isEnabled: isCustomVehiclesEnabled,
  limiter: replayLimiter,
  makes: (y) => liveNhtsa.makes(y),
  models: (y, m) => liveNhtsa.models(y, m),
  bundled: loadVehicle,
  bundledOthers: (v) => familyVehicles(v).slice(1).map(loadVehicle).filter((d): d is VehicleData => d !== null),
  bundledDate: snapshotDate,
  liveFamily: (v) => liveNhtsa.family(v),
};
