import { describe, expect, it } from "vitest";
import { Ledger, MAX_SOURCES_PER_ENTRY, odiSources } from "@/lib/ledger/ledger";
import { ledgerizeCheck, ledgerizeOverview } from "@/lib/ledger/ledgerize";
import { checkPostRemedy } from "@/lib/defectMath/postRemedy";
import { complaint, recall, series, vehicle } from "./helpers/fixtures";

describe("ledger", () => {
  it("assigns sequential ids E-001… and is append-only", () => {
    const l = new Ledger();
    const a = l.add({ kind: "count", label: "a", value: 1, producedBy: "t" });
    const b = l.add({ kind: "count", label: "b", value: 2, producedBy: "t" });
    expect([a, b]).toEqual(["E-001", "E-002"]);
    expect(l.get("E-002")?.value).toBe(2);
    expect(l.has("E-003")).toBe(false);
    const snapshot = l.all();
    snapshot.pop();
    expect(l.size).toBe(2); // all() returns a copy
  });

  it("dedupes sources and caps them at 50 per entry", () => {
    const l = new Ledger();
    const odis = Array.from({ length: 80 }, (_, i) => String(10_000_000 + i));
    const id = l.add({ kind: "count", label: "x", value: 80, sources: odiSources([...odis, odis[0]]), producedBy: "t" });
    expect(l.get(id)?.sources).toHaveLength(MAX_SOURCES_PER_ENTRY);
  });

  it("indexes entries without sources and collects cited ODIs", () => {
    const l = new Ledger();
    l.add({ kind: "count", label: "x", value: 3, sources: odiSources(["11111111"]), producedBy: "t" });
    expect(l.index()).toEqual([{ id: "E-001", label: "x", value: 3 }]);
    expect(l.citedOdis().has("11111111")).toBe(true);
  });
});

describe("ledgerize", () => {
  it("creates one entry per check number and threshold, tagged with the check", () => {
    const l = new Ledger();
    const v = vehicle(2022, series(12, "2022-04-01", 7).map((c) => ({ ...c, narrative: "recall repair done, failed again" })), [
      recall("22V000010", "2022-01-01"),
    ]);
    const r = ledgerizeCheck(checkPostRemedy(v, "FUEL", null), l);
    expect(r.id).toBe("B:FORD_ESCAPE_2022");
    expect(r.ledgerRefs.length).toBeGreaterThan(0);
    for (const id of r.ledgerRefs) expect(l.get(id)?.check).toBe("B");
    const mention = r.ledgerRefs.map((id) => l.get(id)!).find((e) => e.label.startsWith("Complaints after the remedy date"));
    expect(mention?.value).toBe(12);
    expect(mention?.sources.every((s) => s.type === "odi")).toBe(true);
    expect(r.ledgerRefs.some((id) => l.get(id)?.kind === "date")).toBe(true); // remedy-available date
    expect(r.ledgerRefs.some((id) => l.get(id)?.kind === "threshold")).toBe(true);
  });

  it("overview entries carry complaint and recall sources", () => {
    const l = new Ledger();
    const v = vehicle(2022, [complaint("2022-01-01", ["FUEL"])], [recall("22V000001", "2022-01-01", ["FUEL"])]);
    const [row] = ledgerizeOverview(v, l);
    expect(l.get(row.complaintsRef)?.sources[0].type).toBe("odi");
    expect(l.get(row.recallsRef)?.sources[0]).toEqual({ type: "campaign", id: "22V000001" });
  });
});
