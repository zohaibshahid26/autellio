/**
 * Raw NHTSA API record types, with exact field names as observed in live responses
 * (DATA_AND_SAFETY.md §2). These types describe untrusted input: every field is
 * validated or defaulted during ingest, never trusted as-is.
 */

export interface RawComplaintProduct {
  type?: string; // "Vehicle" | "Tire" | ...
  productYear?: string;
  productMake?: string;
  productModel?: string;
  manufacturer?: string;
  size?: string;
}

export interface RawComplaint {
  odiNumber: number;
  manufacturer?: string;
  crash?: boolean;
  fire?: boolean;
  numberOfInjuries?: number;
  numberOfDeaths?: number;
  /** MM/DD/YYYY */
  dateOfIncident?: string;
  /** MM/DD/YYYY */
  dateComplaintFiled?: string;
  /** Dropped at ingest. Never stored or displayed. */
  vin?: string;
  /** Comma-separated labels; a label may itself contain ", " (DATA_AND_SAFETY §3). */
  components?: string;
  summary?: string;
  products?: RawComplaintProduct[];
}

export interface RawComplaintsResponse {
  count: number;
  message?: string;
  results: RawComplaint[];
}

export interface RawRecall {
  Manufacturer?: string;
  NHTSACampaignNumber: string;
  parkIt?: boolean;
  parkOutSide?: boolean;
  overTheAirUpdate?: boolean;
  /** DD/MM/YYYY (differs from complaints!) */
  ReportReceivedDate?: string;
  /** Colon-delimited hierarchy, e.g. "SERVICE BRAKES, HYDRAULIC:FOUNDATION COMPONENTS:DISC:CALIPER" */
  Component?: string;
  Summary?: string;
  Consequence?: string;
  Remedy?: string;
  Notes?: string;
  ModelYear?: string;
  Make?: string;
  Model?: string;
}

export interface RawRecallsResponse {
  Count: number;
  Message?: string;
  results: RawRecall[];
}

export interface VehicleRef {
  make: string; // uppercase, e.g. "FORD"
  model: string; // uppercase, e.g. "ESCAPE"
  modelYear: number;
}

export function complaintsUrl(v: VehicleRef): string {
  const q = new URLSearchParams({ make: v.make, model: v.model, modelYear: String(v.modelYear) });
  return `https://api.nhtsa.gov/complaints/complaintsByVehicle?${q}`;
}

export function recallsUrl(v: VehicleRef): string {
  const q = new URLSearchParams({ make: v.make, model: v.model, modelYear: String(v.modelYear) });
  return `https://api.nhtsa.gov/recalls/recallsByVehicle?${q}`;
}

export function vehicleKey(v: VehicleRef): string {
  return `${v.make}_${v.model}_${v.modelYear}`.replace(/[^A-Z0-9_]/g, "_");
}
