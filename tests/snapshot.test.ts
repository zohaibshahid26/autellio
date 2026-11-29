// Snapshot integrity (PLAN.md check 1.4 and 1.6): every committed snapshot.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMPONENT_GROUPS } from "@/lib/ingest/components";
import { redact, totalHits } from "@/lib/ingest/redact";
import type { Snapshot } from "@/lib/ingest/types";

const DIR = join(process.cwd(), "data", "snapshots");
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const groups = new Set<string>(COMPONENT_GROUPS);

describe("snapshots exist", () => {
  it("has at least one snapshot", () => {
    expect(files.length).toBeGreaterThan(0);
  });
});

describe.each(files)("snapshot %s", (file) => {
  const snap = JSON.parse(readFileSync(join(DIR, file), "utf8")) as Snapshot;

  it("accounts for every raw record", () => {
    expect(snap.complaints.length + snap.metrics.excludedComplaints).toBe(snap.rawCounts.complaints);
    expect(snap.recalls.length + snap.metrics.excludedRecalls).toBe(snap.rawCounts.recalls);
  });

  it("has no vin, products, manufacturer, or notes fields on any record", () => {
    for (const c of snap.complaints) {
      expect(c).not.toHaveProperty("vin");
      expect(c).not.toHaveProperty("products");
      expect(c).not.toHaveProperty("manufacturer");
    }
    for (const r of snap.recalls) expect(r).not.toHaveProperty("notes");
  });

  it("has only ISO dates or null, and reports unparsed dates", () => {
    for (const c of snap.complaints) {
      if (c.filedDate !== null) expect(c.filedDate).toMatch(ISO);
      if (c.incidentDate !== null) expect(c.incidentDate).toMatch(ISO);
    }
    for (const r of snap.recalls) if (r.reportReceivedDate !== null) expect(r.reportReceivedDate).toMatch(ISO);
    expect(typeof snap.metrics.unparsedDates).toBe("number");
  });

  it("maps every label (unmappedLabels = 0) to one of the 18 groups", () => {
    expect(snap.metrics.unmappedLabelList).toEqual([]);
    for (const c of snap.complaints) for (const g of c.groups) expect(groups.has(g)).toBe(true);
    for (const r of snap.recalls) for (const g of r.groups) expect(groups.has(g)).toBe(true);
  });

  it("stores narratives within the 2,000-character limit, already redacted", () => {
    const stop = [snap.vehicle.make, snap.vehicle.model];
    for (const c of snap.complaints) {
      expect(c.narrative.length).toBeLessThanOrEqual(2_000);
      expect(totalHits(redact(c.narrative, { extraStopWords: stop }).hits)).toBe(0);
    }
  });

  it("has unique, numeric ODI numbers sorted ascending", () => {
    const odis = snap.complaints.map((c) => Number(c.odi));
    expect(new Set(odis).size).toBe(odis.length);
    expect([...odis].sort((a, b) => a - b)).toEqual(odis);
  });
});
