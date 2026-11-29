import { COMPONENT_GROUPS, type ComponentGroup } from "../ingest/components";
import type { CleanComplaint, CleanRecall } from "../ingest/types";
import type { VehicleData } from "./types";

export function complaintsInGroup(complaints: CleanComplaint[], group: ComponentGroup): CleanComplaint[] {
  return complaints.filter((c) => c.groups.includes(group));
}

export function recallsInGroup(recalls: CleanRecall[], group: ComponentGroup): CleanRecall[] {
  return recalls.filter((r) => r.groups.includes(group));
}

export interface IncidentCounts {
  complaints: number;
  crash: number;
  fire: number;
  injuries: number;
  deaths: number;
}

/** Counts of complaints mentioning each incident type, plus summed injuries/deaths. Never rates. */
export function incidentCounts(complaints: CleanComplaint[]): IncidentCounts {
  return complaints.reduce<IncidentCounts>(
    (acc, c) => ({
      complaints: acc.complaints + 1,
      crash: acc.crash + (c.crash ? 1 : 0),
      fire: acc.fire + (c.fire ? 1 : 0),
      injuries: acc.injuries + c.injuries,
      deaths: acc.deaths + c.deaths,
    }),
    { complaints: 0, crash: 0, fire: 0, injuries: 0, deaths: 0 },
  );
}

export interface GroupOverviewRow extends IncidentCounts {
  group: ComponentGroup;
  recalls: number;
  campaigns: string[];
}

/** Per-group overview (ARCHITECTURE S3), sorted by complaints desc, then table order. */
export function groupOverview(data: VehicleData): GroupOverviewRow[] {
  const rows = COMPONENT_GROUPS.map((group) => {
    const recalls = recallsInGroup(data.recalls, group);
    return {
      group,
      ...incidentCounts(complaintsInGroup(data.complaints, group)),
      recalls: recalls.length,
      campaigns: recalls.map((r) => r.campaign),
    };
  }).filter((r) => r.complaints > 0 || r.recalls > 0);
  const order = (g: ComponentGroup) => COMPONENT_GROUPS.indexOf(g);
  return rows.sort((a, b) => b.complaints - a.complaints || order(a.group) - order(b.group));
}
