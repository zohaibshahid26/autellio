/**
 * Append-only evidence ledger (ARCHITECTURE §5). Every number shown to an agent
 * or a user gets an id (E-001…) and its sources. Pure: no I/O, no clock.
 */
import type { CheckId, LedgerEntry, LedgerSource } from "../events/types";
import type { VehicleRef } from "../nhtsa/types";

export const MAX_SOURCES_PER_ENTRY = 50;

export type NewLedgerEntry = Omit<LedgerEntry, "id" | "sources"> & { sources?: LedgerSource[] };

export class Ledger {
  private entries: LedgerEntry[] = [];
  private byId = new Map<string, LedgerEntry>();

  add(entry: NewLedgerEntry): string {
    const id = `E-${String(this.entries.length + 1).padStart(3, "0")}`;
    const seen = new Set<string>();
    const sources = (entry.sources ?? []).filter((s) => {
      const key = `${s.type}:${s.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const full: LedgerEntry = { ...entry, id, sources: sources.slice(0, MAX_SOURCES_PER_ENTRY) };
    this.entries.push(full);
    this.byId.set(id, full);
    return id;
  }

  get(id: string): LedgerEntry | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  all(): LedgerEntry[] {
    return [...this.entries];
  }

  get size(): number {
    return this.entries.length;
  }

  /**
   * Compact index for agent briefs: id, label, value (no sources).
   * Verified owner quotes are consumer text (untrusted), so agents see a
   * placeholder instead of the words; the quotes stay in the case file for the UI.
   */
  index(filter: { ids?: readonly string[]; group?: string } = {}): { id: string; label: string; value: number | string }[] {
    const base = filter.ids ? filter.ids.map((id) => this.byId.get(id)).filter((e): e is LedgerEntry => !!e) : this.entries;
    // Overview entries for other component groups are noise once the focus is set.
    const list = filter.group ? base.filter((e) => !e.group || e.group === filter.group) : base;
    return list.map((e) => ({
      id: e.id,
      label: e.label,
      value: e.kind === "quote" ? "(verified owner quote; text withheld from agents)" : e.value,
    }));
  }

  /** All ODI numbers cited anywhere in the ledger. */
  citedOdis(): Set<string> {
    return new Set(this.entries.flatMap((e) => e.sources.filter((s) => s.type === "odi").map((s) => s.id)));
  }
}

export function odiSources(odis: readonly string[]): LedgerSource[] {
  return odis.map((id) => ({ type: "odi" as const, id }));
}

export function campaignSources(campaigns: readonly string[]): LedgerSource[] {
  return campaigns.map((id) => ({ type: "campaign" as const, id }));
}

export function checkOf(entry: LedgerEntry): CheckId | undefined {
  return entry.check;
}

export function sameVehicle(a: VehicleRef, b: VehicleRef): boolean {
  return a.make === b.make && a.model === b.model && a.modelYear === b.modelYear;
}
