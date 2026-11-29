/**
 * Free-text car search ("2020 toyota camry", "camry 2020 toyota", "Honda CR-V 2018"): pull out the model
 * year, then match the make and model against NHTSA's own lists for that year. Pure: the lists are passed in.
 */

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
/** Compact form for loose comparison: "CR-V" and "crv" both become "CRV". */
const compact = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The model year in the text (1995 to next year), and the text without it. */
export function splitYear(text: string, currentYear: number): { year: number | null; rest: string } {
  const m = /\b(19[9]\d|20\d\d)\b/.exec(text);
  const y = m ? Number(m[1]) : null;
  if (y === null || y < 1995 || y > currentYear + 1) return { year: null, rest: text.trim() };
  return { year: y, rest: (text.slice(0, m!.index) + " " + text.slice(m!.index + 4)).replace(/\s+/g, " ").trim() };
}

/** The make named in the text (longest match wins, so "LAND ROVER" beats "LAND"), and the words left over. */
export function findMake(rest: string, makes: string[]): { make: string; remaining: string } | null {
  const words = norm(rest).split(" ").filter(Boolean);
  let best: { make: string; start: number; len: number } | null = null;
  for (const make of makes) {
    const mw = norm(make).split(" ");
    for (let i = 0; i + mw.length <= words.length; i++) {
      if (mw.every((w, k) => words[i + k] === w) && (!best || mw.length > best.len)) best = { make, start: i, len: mw.length };
    }
  }
  if (!best) return null;
  return { make: best.make, remaining: [...words.slice(0, best.start), ...words.slice(best.start + best.len)].join(" ") };
}

/**
 * The model named by the leftover words, from that make's list. Prefers an exact match, then the shortest
 * model that starts with the words, then one that contains them ("camry" picks CAMRY over CAMRY HYBRID).
 */
export function findModel(remaining: string, models: string[]): string | null {
  const q = compact(remaining);
  if (!q) return null;
  const exact = models.find((m) => compact(m) === q);
  if (exact) return exact;
  const byLength = [...models].sort((a, b) => a.length - b.length || a.localeCompare(b));
  return byLength.find((m) => compact(m).startsWith(q)) ?? byLength.find((m) => compact(m).includes(q)) ?? null;
}
