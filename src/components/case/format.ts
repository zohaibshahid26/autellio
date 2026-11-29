// Small display helpers shared by case components.
export const fmtInt = (n: number) => n.toLocaleString("en-US");

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "unknown date";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export function fmtMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" });
}

export function fmtUsd(n: number | null): string {
  if (n === null) return "unknown";
  return `$${n.toFixed(n < 0.1 ? 3 : 2)}`;
}

export function vehicleText(v: { make: string; model: string; modelYear: number }): string {
  const cap = (w: string) => (/\d|-/.test(w) || w.length <= 3 ? w : w.charAt(0) + w.slice(1).toLowerCase());
  return `${v.modelYear} ${cap(v.make)} ${v.model.split(/\s+/).map(cap).join(" ")}`;
}

export const sameVehicle = (a: { make: string; model: string; modelYear: number }, b: { make: string; model: string; modelYear: number }) =>
  a.make === b.make && a.model === b.model && a.modelYear === b.modelYear;
