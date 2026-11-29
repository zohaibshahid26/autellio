/**
 * Pivot menu (AGENTS §2): the only vehicles the Investigator may inspect next.
 * Built by code from snapshot availability, curated siblings, and recall
 * summaries. Option ids P1…P8 are assigned after priority ordering.
 */
import { MAX_MENU_OPTIONS } from "../config";
import type { ComponentGroup } from "../ingest/components";
import type { VehicleRef } from "../nhtsa/types";
import { recallsInGroup } from "./incidents";
import { vehicleLabel, type VehicleData } from "./types";

export type MenuOptionType = "RECALL_NAMED" | "ADJ_YEAR" | "SIBLING";

export interface MenuOption {
  optionId: string;
  type: MenuOptionType;
  vehicle: VehicleRef;
  why: string;
}

export interface SiblingPair {
  base: { make: string; model: string };
  sibling: { make: string; model: string };
  evidence: string;
}

/** All model years named in a recall summary: "2021-2022" ranges and single years. */
export function yearsNamed(summary: string): Set<number> {
  const years = new Set<number>();
  for (const m of summary.matchAll(/\b((?:19|20)\d{2})\s*(?:-|–|to|through)\s*((?:19|20)\d{2})\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (b >= a && b - a <= 15) for (let y = a; y <= b; y++) years.add(y);
  }
  for (const m of summary.matchAll(/\b((?:19|20)\d{2})\b/g)) years.add(Number(m[1]));
  return years;
}

function namesModel(summary: string, model: string): boolean {
  const escaped = model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`\\b${escaped}\\b`, "i").test(summary);
}

function siblingsOf(base: VehicleRef, pairs: readonly SiblingPair[]): { make: string; model: string; evidence: string }[] {
  const out: { make: string; model: string; evidence: string }[] = [];
  for (const p of pairs) {
    if (p.base.make === base.make && p.base.model === base.model) out.push({ ...p.sibling, evidence: p.evidence });
    else if (p.sibling.make === base.make && p.sibling.model === base.model) out.push({ ...p.base, evidence: p.evidence });
  }
  return out;
}

export function buildPivotMenu(
  base: VehicleData,
  group: ComponentGroup,
  isAvailable: (v: VehicleRef) => boolean,
  siblingPairs: readonly SiblingPair[],
  maxOptions: number = MAX_MENU_OPTIONS,
): MenuOption[] {
  const b = base.vehicle;
  const groupRecalls = recallsInGroup(base.recalls, group);

  type Candidate = { vehicle: VehicleRef; type: MenuOptionType; priority: number; why: string };
  const candidates: Candidate[] = [];

  for (const delta of [-1, 1, -2, 2]) {
    const v = { ...b, modelYear: b.modelYear + delta };
    if (!isAvailable(v)) continue;
    candidates.push({
      vehicle: v,
      type: "ADJ_YEAR",
      priority: Math.abs(delta) === 1 ? 1 : 3,
      why: `Adjacent model year (${delta > 0 ? "+" : ""}${delta}); not examined yet.`,
    });
  }
  for (const s of siblingsOf(b, siblingPairs)) {
    const v = { make: s.make, model: s.model, modelYear: b.modelYear };
    if (!isAvailable(v)) continue;
    candidates.push({ vehicle: v, type: "SIBLING", priority: 2, why: `Curated platform sibling (${s.evidence.split(" in ")[0].toLowerCase()} in recall summaries).` });
  }

  // Promote any candidate that a focus-group recall summary names (model + year).
  for (const c of candidates) {
    const naming = groupRecalls.find(
      (r) => namesModel(r.summary, c.vehicle.model) && yearsNamed(r.summary).has(c.vehicle.modelYear),
    );
    if (naming) {
      c.type = "RECALL_NAMED";
      c.priority = 0;
      c.why = `Recall ${naming.campaign} names the ${vehicleLabel(c.vehicle)}; not examined yet.`;
    }
  }

  return candidates
    .sort((x, y) => x.priority - y.priority || x.vehicle.modelYear - y.vehicle.modelYear || x.vehicle.model.localeCompare(y.vehicle.model))
    .slice(0, maxOptions)
    .map((c, i) => ({ optionId: `P${i + 1}`, type: c.type, vehicle: c.vehicle, why: c.why }));
}
