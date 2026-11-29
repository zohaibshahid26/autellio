import type { ComponentGroup } from "./components";
import type { RedactionHits } from "./redact";
import type { VehicleRef } from "../nhtsa/types";

/** A complaint after ingest: no VIN, redacted narrative, ISO dates (DATA_AND_SAFETY §6). */
export interface CleanComplaint {
  odi: string;
  groups: ComponentGroup[];
  labels: string[];
  crash: boolean;
  fire: boolean;
  injuries: number;
  deaths: number;
  incidentDate: string | null;
  /** null when the source date failed strict parsing (excluded from checks B/C). */
  filedDate: string | null;
  narrative: string;
}

export interface CleanRecall {
  campaign: string;
  groups: ComponentGroup[];
  componentPath: string;
  reportReceivedDate: string | null;
  summary: string;
  consequence: string;
  remedy: string;
  parkIt: boolean;
  parkOutSide: boolean;
  overTheAirUpdate: boolean;
}

export interface IngestMetrics {
  unmappedLabels: number;
  unmappedLabelList: string[];
  unparsedDates: number;
  excludedComplaints: number;
  excludedRecalls: number;
}

export interface Snapshot {
  schemaVersion: 1;
  vehicle: VehicleRef;
  fetchedAt: string;
  sources: string[];
  rawCounts: { complaints: number; recalls: number };
  complaints: CleanComplaint[];
  recalls: CleanRecall[];
  metrics: IngestMetrics;
  redaction: { version: 1; hits: RedactionHits };
}
