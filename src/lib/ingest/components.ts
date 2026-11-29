/**
 * Component normalization (DATA_AND_SAFETY.md §3). A hand-written lookup table,
 * never an LLM, maps NHTSA labels to 18 component groups.
 */

export const COMPONENT_GROUPS = [
  "FUEL",
  "ENGINE",
  "POWERTRAIN",
  "BRAKES",
  "STEERING",
  "SUSPENSION",
  "ELECTRICAL",
  "AIRBAGS",
  "SEAT_BELTS",
  "SEATS",
  "STRUCTURE",
  "LATCHES_LOCKS",
  "LIGHTING",
  "VISIBILITY",
  "WHEELS_TIRES",
  "DRIVER_ASSIST",
  "SPEED_CONTROL",
  "OTHER",
] as const;

export type ComponentGroup = (typeof COMPONENT_GROUPS)[number];

/** Plain-English names for the UI (DESIGN.md §9). */
export const COMPONENT_GROUP_NAMES: Record<ComponentGroup, string> = {
  FUEL: "Fuel system",
  ENGINE: "Engine",
  POWERTRAIN: "Powertrain",
  BRAKES: "Brakes",
  STEERING: "Steering",
  SUSPENSION: "Suspension",
  ELECTRICAL: "Electrical system",
  AIRBAGS: "Airbags",
  SEAT_BELTS: "Seat belts",
  SEATS: "Seats",
  STRUCTURE: "Structure",
  LATCHES_LOCKS: "Latches and locks",
  LIGHTING: "Lighting",
  VISIBILITY: "Visibility and wipers",
  WHEELS_TIRES: "Wheels and tires",
  DRIVER_ASSIST: "Driver assistance",
  SPEED_CONTROL: "Speed control",
  OTHER: "Other or unknown",
};

/**
 * The single lookup table. Keys are complaint labels or the first segment
 * (before ":") of a recall `Component`. Labels that NHTSA uses but that have no
 * dedicated group map to OTHER explicitly, so they don't count as "unmapped".
 */
export const COMPONENT_LABEL_TABLE: Readonly<Record<string, ComponentGroup>> = {
  "FUEL/PROPULSION SYSTEM": "FUEL",
  "FUEL SYSTEM, GASOLINE": "FUEL",
  "FUEL SYSTEM, DIESEL": "FUEL",
  "FUEL SYSTEM, OTHER": "FUEL",
  ENGINE: "ENGINE",
  "ENGINE AND ENGINE COOLING": "ENGINE",
  "POWER TRAIN": "POWERTRAIN",
  "SERVICE BRAKES": "BRAKES",
  "SERVICE BRAKES, HYDRAULIC": "BRAKES",
  "SERVICE BRAKES, AIR": "BRAKES",
  "SERVICE BRAKES, ELECTRIC": "BRAKES",
  "PARKING BRAKE": "BRAKES",
  STEERING: "STEERING",
  SUSPENSION: "SUSPENSION",
  "ELECTRICAL SYSTEM": "ELECTRICAL",
  "AIR BAGS": "AIRBAGS",
  "SEAT BELTS": "SEAT_BELTS",
  SEATS: "SEATS",
  STRUCTURE: "STRUCTURE",
  "LATCHES/LOCKS/LINKAGES": "LATCHES_LOCKS",
  "EXTERIOR LIGHTING": "LIGHTING",
  "INTERIOR LIGHTING": "LIGHTING",
  VISIBILITY: "VISIBILITY",
  "VISIBILITY/WIPER": "VISIBILITY",
  WHEELS: "WHEELS_TIRES",
  TIRES: "WHEELS_TIRES",
  "FORWARD COLLISION AVOIDANCE": "DRIVER_ASSIST",
  "LANE DEPARTURE": "DRIVER_ASSIST",
  "BACK OVER PREVENTION": "DRIVER_ASSIST",
  "ELECTRONIC STABILITY CONTROL (ESC)": "DRIVER_ASSIST",
  "TRACTION CONTROL SYSTEM": "DRIVER_ASSIST",
  "VEHICLE SPEED CONTROL": "SPEED_CONTROL",
  "UNKNOWN OR OTHER": "OTHER",
  "OTHER/I AM NOT SURE": "OTHER",
  // Known NHTSA labels with no dedicated group (explicit, not "unmapped").
  // Added from Phase 1 snapshots; fire is an incident flag, not a group.
  EQUIPMENT: "OTHER",
  "EQUIPMENT ADAPTIVE/MOBILITY": "OTHER",
  FIRERELATED: "OTHER",
  COMMUNICATION: "OTHER",
  "CARRY HANDLE, SHELL, BASE": "OTHER", // child-seat labels
  "CHEST CLIP, BUCKLE, HARNESS": "OTHER",
};

/**
 * Split a complaint `components` string. NHTSA joins labels with "," and no
 * space, while a label itself can contain ", " (e.g. "FUEL SYSTEM, GASOLINE").
 */
export function splitComplaintComponents(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/,(?! )/)
    .map((label) => label.trim().toUpperCase())
    .filter((label) => label.length > 0);
}

export interface GroupMapping {
  groups: ComponentGroup[]; // unique, table order
  labels: string[];
  unmapped: string[]; // labels not in the table (mapped to OTHER)
}

function orderGroups(set: Set<ComponentGroup>): ComponentGroup[] {
  return COMPONENT_GROUPS.filter((g) => set.has(g));
}

export function mapLabels(labels: string[]): GroupMapping {
  const groups = new Set<ComponentGroup>();
  const unmapped: string[] = [];
  for (const label of labels) {
    const group = COMPONENT_LABEL_TABLE[label];
    if (group) groups.add(group);
    else {
      groups.add("OTHER");
      unmapped.push(label);
    }
  }
  return { groups: orderGroups(groups), labels, unmapped };
}

export function mapComplaintComponents(raw: string | null | undefined): GroupMapping {
  const labels = splitComplaintComponents(raw);
  if (labels.length === 0) return { groups: ["OTHER"], labels: [], unmapped: [] };
  return mapLabels(labels);
}

/** Recall `Component`: map the first segment before ":". */
export function mapRecallComponent(componentPath: string | null | undefined): GroupMapping {
  const first = (componentPath ?? "").split(":")[0].trim().toUpperCase();
  if (!first) return { groups: ["OTHER"], labels: [], unmapped: [] };
  return mapLabels([first]);
}

export function isComponentGroup(value: string): value is ComponentGroup {
  return (COMPONENT_GROUPS as readonly string[]).includes(value);
}
