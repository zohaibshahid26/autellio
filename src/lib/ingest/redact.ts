/**
 * PII redaction pipeline (DATA_AND_SAFETY.md §5). Pure and idempotent:
 * redact(redact(x).text).text === redact(x).text.
 *
 * Runs at ingest, before storage, display, or any LLM call. The same function
 * doubles as the detector for gate G5 and scripts/scan-pii.ts: text that is
 * already clean produces zero hits.
 */

export type RedactionKind = "email" | "url" | "phone" | "vin" | "id" | "address" | "name";
export type RedactionHits = Record<RedactionKind, number>;

export interface RedactOptions {
  /** Extra capitalized words that are never names, e.g. the case's make and model. */
  extraStopWords?: readonly string[];
}

export interface RedactResult {
  text: string;
  hits: RedactionHits;
}

export const REDACTION_TOKENS = ["[EMAIL]", "[URL]", "[PHONE]", "[VIN]", "[ID]", "[ADDRESS]", "[NAME]"] as const;

export function emptyHits(): RedactionHits {
  return { email: 0, url: 0, phone: 0, vin: 0, id: 0, address: 0, name: 0 };
}

export function totalHits(hits: RedactionHits): number {
  return Object.values(hits).reduce((a, b) => a + b, 0);
}

// ---------------------------------------------------------------------------
// Patterns (order matters; see DATA_AND_SAFETY §5)
// ---------------------------------------------------------------------------
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const PHONE = /(?<!\d)(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;
// 17-char VIN alphabet (no I, O, Q) with at least one digit, so long all-caps words are safe.
const VIN_17 = /\b(?=[A-HJ-NPR-Z]*\d)[A-HJ-NPR-Z0-9]{17}\b/g;
const VIN_AFTER_LABEL = /\b(VIN)[:#\s]*(?=[A-HJ-NPR-Z]*\d)[A-HJ-NPR-Z0-9]{8,17}\b/gi;
// 7+ digit runs (account, claim, case numbers) unless they are mileage or a
// hyphenated part-number segment (e.g. "LJ6Z-1234567-B" keeps its digits).
const LONG_ID = /(?<![\d,.\-])\b\d{7,}\b(?![.,]\d|-)(?!\s*(?:mi|mile|miles|km)\b)/gi;
// Mixed case: "1200 Maple Grove Ave", "525 N 16th St". Words may be capitalized
// words, a compass letter, or an ordinal. A model year (1980–2039) is never a
// house number, so "2024 Ford Escape St" (a trim) is left alone.
const STREET =
  /\b(?!(?:19[89]\d|20[0-3]\d)\s)\d{1,6}\s+(?:(?:[A-Z][a-z]+|[NSEW]\.?|\d{1,3}(?:st|nd|rd|th))\s){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Pl|Place|Hwy|Highway|Pkwy|Parkway)\b\.?/g;
// ALL CAPS (common in older NHTSA narratives): "27550 WOODWARD AVE". Needs a 3–6
// digit house number and excludes HWY/HIGHWAY so "AT 65 MPH ON THE HWY" stays intact.
const STREET_CAPS =
  /\b(?!(?:19[89]\d|20[0-3]\d)\s)\d{3,6}\s+(?:(?:[A-Z]{2,}|[NSEW]\.?|\d{1,3}(?:ST|ND|RD|TH))\s){1,4}(?:ST|STREET|AVE|AVENUE|RD|ROAD|BLVD|BOULEVARD|DR|DRIVE|LN|LANE|CT|COURT|PL|PLACE|PKWY|PARKWAY)\b\.?/g;
const US_STATES =
  "AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY";
// "City, ST 12345": only after a comma, and never when followed by a mileage unit.
const STATE_ZIP = new RegExp(
  `(?<=,\\s?)\\b(?:${US_STATES})\\s\\d{5}(?:-\\d{4})?\\b(?!\\s*(?:mi|mile|miles|km|MI|MILE|MILES|KM)\\b)`,
  "g",
);

// Names: triggers match case-insensitively; the name itself is checked case-sensitively.
const HONORIFIC_TRIGGER = /\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+/g; // case-sensitive: "miss" the verb is not a trigger
const SELF_ID_TRIGGER = /\b(?:my name is|this is)\s+/gi;
const ROLE_TRIGGER =
  /\b(?:advisor|adviser|manager|technician|tech|mechanic|salesman|salesperson|rep|representative|agent|supervisor)\s+(?:named\s+)?/gi;
const SIGNOFF_TRIGGER = /\b(?:thanks|thank you|regards|sincerely),?\s+/gi;
const NAME_WORDS = /^([A-Z][a-z]+)(?:\s+([A-Z][a-z]+))?\b/;

const BASE_STOP_WORDS = [
  // sentence starters and function words
  "The", "This", "That", "These", "Those", "It", "Its", "I", "My", "We", "Our", "They", "Their", "He", "She",
  "His", "Her", "You", "Your", "When", "After", "While", "Then", "Also", "But", "And", "Or", "So", "If", "On",
  "In", "At", "To", "Of", "For", "With", "From", "As", "A", "An", "No", "Yes", "Not", "Now", "Today",
  "Yesterday", "Tomorrow", "Recall", "Service", "Dealer", "Dealership", "Vehicle", "Car", "Truck", "Engine",
  "Please", "Again", "Still", "Very", "Just",
  // vehicle makes and common models
  "Ford", "Lincoln", "Mercury", "Chevrolet", "Chevy", "Gmc", "Buick", "Cadillac", "Toyota", "Lexus", "Honda",
  "Acura", "Nissan", "Infiniti", "Hyundai", "Kia", "Genesis", "Mazda", "Subaru", "Volkswagen", "Audi",
  "Porsche", "Mercedes", "Benz", "Jeep", "Dodge", "Ram", "Chrysler", "Fiat", "Tesla", "Volvo", "Mitsubishi",
  "Mini", "Jaguar", "Land", "Rover", "Rivian", "Lucid", "Polestar", "Escape", "Bronco", "Sport", "Corsair",
  "Explorer", "Aviator", "Corolla", "Camry", "Civic", "Accord", "Rogue",
  // months and days
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December", "Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  // US state name words
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "Florida",
  "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine",
  "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska",
  "Nevada", "New", "Hampshire", "Jersey", "Mexico", "York", "North", "South", "Carolina", "Dakota", "Ohio",
  "Oklahoma", "Oregon", "Pennsylvania", "Rhode", "Island", "Tennessee", "Texas", "Utah", "Vermont",
  "Virginia", "Washington", "West", "Wisconsin", "Wyoming",
];

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function buildStopSet(extra: readonly string[] = []): Set<string> {
  const set = new Set(BASE_STOP_WORDS);
  for (const phrase of extra) for (const w of phrase.split(/[\s-]+/)) if (w) set.add(titleCase(w));
  return set;
}

/**
 * For each trigger match, take up to two following capitalized words as a name,
 * skipping stop-listed words. `replaceTrigger` replaces trigger + name with [NAME]
 * (honorifics); otherwise only the name is replaced.
 */
function redactNames(
  text: string,
  trigger: RegExp,
  stop: Set<string>,
  replaceTrigger: boolean,
  requireEnd: boolean,
  hits: RedactionHits,
): string {
  const edits: { start: number; end: number }[] = [];
  for (const m of text.matchAll(trigger)) {
    const triggerStart = m.index ?? 0;
    const nameStart = triggerStart + m[0].length;
    const nm = NAME_WORDS.exec(text.slice(nameStart));
    if (!nm) continue;
    const first = nm[1];
    const second = nm[2];
    if (stop.has(first)) continue;
    let nameLength = first.length;
    if (second && !stop.has(second)) nameLength = nm[0].length;
    const end = nameStart + nameLength;
    if (requireEnd && !/^\s*[.!]?\s*$/.test(text.slice(end))) continue;
    edits.push({ start: replaceTrigger ? triggerStart : nameStart, end });
  }
  if (edits.length === 0) return text;
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + "[NAME]" + out.slice(e.end);
    hits.name++;
  }
  return out;
}

function replaceCounting(text: string, re: RegExp, token: string, kind: RedactionKind, hits: RedactionHits) {
  return text.replace(re, () => {
    hits[kind]++;
    return token;
  });
}

/** Redact one free-text field. Collapses whitespace; does not truncate. */
export function redact(input: string | null | undefined, opts: RedactOptions = {}): RedactResult {
  const hits = emptyHits();
  let text = (input ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!text) return { text: "", hits };

  text = replaceCounting(text, EMAIL, "[EMAIL]", "email", hits);
  // Keep trailing sentence punctuation outside the URL token.
  text = text.replace(URL, (m) => {
    hits.url++;
    const trail = /[.,;:!?)\]]+$/.exec(m)?.[0] ?? "";
    return "[URL]" + trail;
  });
  text = replaceCounting(text, PHONE, "[PHONE]", "phone", hits);
  text = replaceCounting(text, VIN_17, "[VIN]", "vin", hits);
  text = text.replace(VIN_AFTER_LABEL, (_m, label: string) => {
    hits.vin++;
    return `${label} [VIN]`;
  });
  text = replaceCounting(text, LONG_ID, "[ID]", "id", hits);
  text = replaceCounting(text, STREET, "[ADDRESS]", "address", hits);
  text = replaceCounting(text, STREET_CAPS, "[ADDRESS]", "address", hits);
  text = replaceCounting(text, STATE_ZIP, "[ADDRESS]", "address", hits);

  const stop = buildStopSet(opts.extraStopWords);
  text = redactNames(text, HONORIFIC_TRIGGER, stop, true, false, hits);
  text = redactNames(text, SELF_ID_TRIGGER, stop, false, false, hits);
  text = redactNames(text, ROLE_TRIGGER, stop, false, false, hits);
  text = redactNames(text, SIGNOFF_TRIGGER, stop, false, true, hits);
  // NHTSA's own "XXX" masks are left as-is (step 10).
  return { text, hits };
}

/** Truncate at a word boundary with an ellipsis (step 11). */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + "…";
}

export const TEXT_LIMITS = {
  STORED: 2_000,
  LLM_INPUT: 900,
  DISPLAY: 600,
} as const;

/** True if the text contains any redaction token (Reader quotes must not). */
export function containsRedactionToken(text: string): boolean {
  return REDACTION_TOKENS.some((t) => text.includes(t));
}
