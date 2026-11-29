import { isComponentGroup, type ComponentGroup } from "../ingest/components";

/** URL form of a part, used by /investigate/{car}/{part}: "seat-belts" for SEAT_BELTS. */
export const partSlug = (g: ComponentGroup): string => g.toLowerCase().replace(/_/g, "-");

/** The part a URL segment names, or null. */
export function groupFromSlug(slug: string): ComponentGroup | null {
  const g = slug.toUpperCase().replace(/-/g, "_");
  return isComponentGroup(g) ? g : null;
}
