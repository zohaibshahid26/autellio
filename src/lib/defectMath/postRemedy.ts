/**
 * Check B: after the fix (SPEC §7.2 B).
 *
 * For each recall in the focus group, the remedy-available date is the report
 * date + REMEDY_LAG_DAYS (a proxy). Per recall we count complaints filed
 * strictly after that date, and the subset whose narrative mentions a recall
 * repair (deterministic keyword rule). The recall with the most mentions is reported.
 *
 * B1: post-remedy complaints that mention a recall repair ≥ POST_REMEDY_MIN.
 *     (Counting every later complaint flagged nearly every vehicle in Phase 1.)
 * B2: complaints whose Reader tag says "repair performed, problem recurred" AND
 *     whose quote passed gate G3, ≥ RECURRENCE_QUOTES_MIN. null = Reader not run.
 */
import { THRESHOLDS } from "../config";
import type { ComponentGroup } from "../ingest/components";
import { addDays } from "../ingest/dates";
import { complaintsInGroup, recallsInGroup } from "./incidents";
import type { CheckOutcome, VehicleData } from "./types";

export interface PostRemedyRow {
  campaign: string;
  reportReceivedDate: string;
  remedyAvailableDate: string;
  filedAfter: number;
  filedAfterMentioningRepair: number;
}

const RECALL_WORD = /\brecall/i;
const REPAIR_WORD = /\b(repair|fix|replac|reprogram|update|reflash|perform|complet|done)/i;
/** Deterministic keyword rule: the narrative mentions a recall and a repair action. */
export function mentionsRecallRepair(narrative: string): boolean {
  return RECALL_WORD.test(narrative) && REPAIR_WORD.test(narrative);
}

export function checkPostRemedy(
  data: VehicleData,
  group: ComponentGroup,
  verifiedRecurrenceOdis: readonly string[] | null,
  th: { lagDays: number; postRemedyMin: number; recurrenceQuotesMin: number } = {
    lagDays: THRESHOLDS.REMEDY_LAG_DAYS,
    postRemedyMin: THRESHOLDS.POST_REMEDY_MIN,
    recurrenceQuotesMin: THRESHOLDS.RECURRENCE_QUOTES_MIN,
  },
): CheckOutcome {
  const complaints = complaintsInGroup(data.complaints, group);
  const recalls = recallsInGroup(data.recalls, group).filter((r) => r.reportReceivedDate);
  const thresholds = {
    REMEDY_LAG_DAYS: th.lagDays,
    POST_REMEDY_MIN: th.postRemedyMin,
    RECURRENCE_QUOTES_MIN: th.recurrenceQuotesMin,
  };

  const groupOdis = new Set(complaints.map((c) => c.odi));
  const b2 =
    verifiedRecurrenceOdis === null ? null : [...new Set(verifiedRecurrenceOdis)].filter((o) => groupOdis.has(o)).sort();

  if (recalls.length === 0) {
    return {
      check: "B",
      vehicle: data.vehicle,
      group,
      flagged: false,
      label: "No recall for this component",
      numbers: { recallsInGroup: 0 },
      thresholds,
      evidence: { odis: [], campaigns: [] },
      detail: { rows: [], topCampaign: null, b2Status: b2 === null ? "reader_not_run" : "counted" },
    };
  }

  const rows = recalls.map((r) => {
    const remedyAvailableDate = addDays(r.reportReceivedDate as string, th.lagDays);
    const after = complaints.filter((c) => c.filedDate !== null && c.filedDate > remedyAvailableDate);
    const mentioning = after.filter((c) => mentionsRecallRepair(c.narrative));
    return {
      campaign: r.campaign,
      reportReceivedDate: r.reportReceivedDate as string,
      remedyAvailableDate,
      filedAfter: after.length,
      filedAfterMentioningRepair: mentioning.length,
      mentioningOdis: mentioning.map((c) => c.odi),
    };
  });
  rows.sort(
    (a, b) =>
      b.filedAfterMentioningRepair - a.filedAfterMentioningRepair ||
      b.filedAfter - a.filedAfter ||
      a.campaign.localeCompare(b.campaign),
  );
  const top = rows[0];

  const b1Flag = top.filedAfterMentioningRepair >= th.postRemedyMin;
  const b2Flag = b2 !== null && b2.length >= th.recurrenceQuotesMin;
  const label = b1Flag || b2Flag ? `Complaints continue after remedy (${top.campaign})` : "No post-remedy pattern";

  const numbers: Record<string, number> = {
    recallsInGroup: recalls.length,
    filedAfterRemedy: top.filedAfter,
    afterRemedyMentioningRepair: top.filedAfterMentioningRepair,
  };
  if (b2 !== null) numbers.verifiedRecurrenceQuotes = b2.length;

  return {
    check: "B",
    vehicle: data.vehicle,
    group,
    flagged: b1Flag || b2Flag,
    label,
    numbers,
    thresholds,
    evidence: { odis: [...new Set([...top.mentioningOdis, ...(b2 ?? [])])], campaigns: rows.map((r) => r.campaign) },
    detail: {
      rows: rows.map((r) => ({
        campaign: r.campaign,
        reportReceivedDate: r.reportReceivedDate,
        remedyAvailableDate: r.remedyAvailableDate,
        filedAfter: r.filedAfter,
        filedAfterMentioningRepair: r.filedAfterMentioningRepair,
      })),
      topCampaign: top.campaign,
      topRemedyAvailableDate: top.remedyAvailableDate,
      b2Status: b2 === null ? "reader_not_run" : "counted",
      b2Odis: b2 ?? [],
    },
  };
}
