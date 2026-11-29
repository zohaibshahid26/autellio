/**
 * Raw NHTSA responses → clean, redacted records (DATA_AND_SAFETY §2, §5).
 * Drops vin, products, manufacturer, and Notes. Pure: `fetchedAt` is passed in.
 */
import { mapComplaintComponents, mapRecallComponent } from "./components";
import { parseComplaintDate, parseRecallDate } from "./dates";
import { TEXT_LIMITS, emptyHits, redact, truncate, type RedactionHits } from "./redact";
import type { CleanComplaint, CleanRecall, IngestMetrics, Snapshot } from "./types";
import {
  complaintsUrl,
  recallsUrl,
  type RawComplaint,
  type RawComplaintsResponse,
  type RawRecall,
  type RawRecallsResponse,
  type VehicleRef,
} from "../nhtsa/types";

function addHits(total: RedactionHits, more: RedactionHits) {
  for (const k of Object.keys(total) as (keyof RedactionHits)[]) total[k] += more[k];
}

function sameText(a: string | undefined, b: string): boolean {
  return (a ?? "").trim().toUpperCase() === b.toUpperCase();
}

/** A complaint matches if any Vehicle product equals the request (or products are absent). */
function complaintMatches(c: RawComplaint, v: VehicleRef): boolean {
  const vehicles = (c.products ?? []).filter((p) => sameText(p.type, "VEHICLE"));
  if (vehicles.length === 0) return true;
  return vehicles.some(
    (p) => sameText(p.productMake, v.make) && sameText(p.productModel, v.model) && p.productYear === String(v.modelYear),
  );
}

function recallMatches(r: RawRecall, v: VehicleRef): boolean {
  if (!r.Make && !r.Model && !r.ModelYear) return true;
  return sameText(r.Make, v.make) && sameText(r.Model, v.model) && r.ModelYear === String(v.modelYear);
}

export interface IngestResult {
  complaints: CleanComplaint[];
  recalls: CleanRecall[];
  metrics: IngestMetrics;
  hits: RedactionHits;
}

export function ingestVehicle(
  vehicle: VehicleRef,
  rawComplaints: RawComplaintsResponse,
  rawRecalls: RawRecallsResponse,
): IngestResult {
  const hits = emptyHits();
  const stopWords = [vehicle.make, vehicle.model];
  const unmapped = new Set<string>();
  const metrics: IngestMetrics = { unmappedLabels: 0, unmappedLabelList: [], unparsedDates: 0, excludedComplaints: 0, excludedRecalls: 0 };

  const clean = (text: string | undefined, limit: number) => {
    const r = redact(text, { extraStopWords: stopWords });
    addHits(hits, r.hits);
    return truncate(r.text, limit);
  };

  const complaints: CleanComplaint[] = [];
  for (const c of rawComplaints.results ?? []) {
    if (!complaintMatches(c, vehicle)) {
      metrics.excludedComplaints++;
      continue;
    }
    const mapping = mapComplaintComponents(c.components);
    mapping.unmapped.forEach((l) => unmapped.add(l));
    const filedDate = parseComplaintDate(c.dateComplaintFiled);
    if (!filedDate) metrics.unparsedDates++;
    // Explicit field picks: vin, products, and manufacturer are never copied.
    complaints.push({
      odi: String(c.odiNumber),
      groups: mapping.groups,
      labels: mapping.labels,
      crash: c.crash === true,
      fire: c.fire === true,
      injuries: Number.isFinite(c.numberOfInjuries) ? Number(c.numberOfInjuries) : 0,
      deaths: Number.isFinite(c.numberOfDeaths) ? Number(c.numberOfDeaths) : 0,
      incidentDate: parseComplaintDate(c.dateOfIncident),
      filedDate,
      narrative: clean(c.summary, TEXT_LIMITS.STORED),
    });
  }

  const recalls: CleanRecall[] = [];
  for (const r of rawRecalls.results ?? []) {
    if (!recallMatches(r, vehicle)) {
      metrics.excludedRecalls++;
      continue;
    }
    const mapping = mapRecallComponent(r.Component);
    mapping.unmapped.forEach((l) => unmapped.add(l));
    const reportReceivedDate = parseRecallDate(r.ReportReceivedDate);
    if (!reportReceivedDate) metrics.unparsedDates++;
    // Notes (boilerplate contact text) is never copied.
    recalls.push({
      campaign: r.NHTSACampaignNumber,
      groups: mapping.groups,
      componentPath: (r.Component ?? "").trim(),
      reportReceivedDate,
      summary: clean(r.Summary, TEXT_LIMITS.STORED),
      consequence: clean(r.Consequence, TEXT_LIMITS.STORED),
      remedy: clean(r.Remedy, TEXT_LIMITS.STORED),
      parkIt: r.parkIt === true,
      parkOutSide: r.parkOutSide === true,
      overTheAirUpdate: r.overTheAirUpdate === true,
    });
  }

  metrics.unmappedLabelList = [...unmapped].sort();
  metrics.unmappedLabels = metrics.unmappedLabelList.length;
  complaints.sort((a, b) => Number(a.odi) - Number(b.odi));
  recalls.sort((a, b) => a.campaign.localeCompare(b.campaign));
  return { complaints, recalls, metrics, hits };
}

export function buildSnapshot(
  vehicle: VehicleRef,
  rawComplaints: RawComplaintsResponse,
  rawRecalls: RawRecallsResponse,
  fetchedAt: string,
): Snapshot {
  const r = ingestVehicle(vehicle, rawComplaints, rawRecalls);
  return {
    schemaVersion: 1,
    vehicle,
    fetchedAt,
    sources: [complaintsUrl(vehicle), recallsUrl(vehicle)],
    rawCounts: {
      complaints: (rawComplaints.results ?? []).length,
      recalls: (rawRecalls.results ?? []).length,
    },
    complaints: r.complaints,
    recalls: r.recalls,
    metrics: r.metrics,
    redaction: { version: 1, hits: r.hits },
  };
}
