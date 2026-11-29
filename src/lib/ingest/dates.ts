/**
 * Strict, field-specific date parsers (DATA_AND_SAFETY.md §2).
 *
 * NHTSA complaints use MM/DD/YYYY; NHTSA recalls use DD/MM/YYYY. A generic
 * parser would silently swap day and month for recalls, so each field gets its
 * own parser and there is deliberately no Date.parse fallback.
 *
 * All functions are pure and return ISO "YYYY-MM-DD" strings or null.
 */

const SLASH_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

function isoIfValid(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  // Reject impossible calendar dates such as 31 Feb (Date would roll them over).
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Complaint `dateOfIncident` / `dateComplaintFiled`: MM/DD/YYYY. */
export function parseComplaintDate(raw: string | null | undefined): string | null {
  const m = SLASH_DATE.exec((raw ?? "").trim());
  if (!m) return null;
  return isoIfValid(Number(m[3]), Number(m[1]), Number(m[2]));
}

/** Recall `ReportReceivedDate`: DD/MM/YYYY. */
export function parseRecallDate(raw: string | null | undefined): string | null {
  const m = SLASH_DATE.exec((raw ?? "").trim());
  if (!m) return null;
  return isoIfValid(Number(m[3]), Number(m[2]), Number(m[1]));
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since the Unix epoch for an ISO date (UTC, no clock dependency). */
export function isoToDayNumber(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new Error(`not an ISO date: ${iso}`);
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

export function dayNumberToIso(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return dayNumberToIso(isoToDayNumber(iso) + days);
}

/** "YYYY-MM" month key for bucketing. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** "YYYY-Qn" calendar quarter key. */
export function quarterKey(iso: string): string {
  const month = Number(iso.slice(5, 7));
  return `${iso.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
}
