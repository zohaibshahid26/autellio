import { describe, expect, it } from "vitest";
import { buildSnapshot } from "@/lib/ingest";
import type { RawComplaintsResponse, RawRecallsResponse, VehicleRef } from "@/lib/nhtsa/types";

// Synthetic fixtures shaped like live NHTSA responses ("synthetic": true).
const vehicle: VehicleRef = { make: "FORD", model: "ESCAPE", modelYear: 2022 };

const complaints: RawComplaintsResponse = {
  count: 3,
  results: [
    {
      odiNumber: 90000002,
      manufacturer: "Ford Motor Company",
      crash: true,
      fire: false,
      numberOfInjuries: 1,
      numberOfDeaths: 0,
      dateOfIncident: "11/03/2022",
      dateComplaintFiled: "11/05/2022",
      vin: "1FMCU9G6XNU",
      components: "FUEL SYSTEM, GASOLINE,ENGINE",
      summary: "Engine stalled. Call me at (555) 013-2468. service advisor named Jordan Testperson said wait.",
      products: [{ type: "Vehicle", productYear: "2022", productMake: "FORD", productModel: "ESCAPE" }],
    },
    {
      odiNumber: 90000001,
      dateComplaintFiled: "13/45/2022", // invalid on purpose
      components: "FLUX CAPACITOR",
      summary: "Synthetic complaint.",
      products: [{ type: "Vehicle", productYear: "2022", productMake: "FORD", productModel: "ESCAPE" }],
    },
    {
      odiNumber: 90000003,
      dateComplaintFiled: "01/02/2023",
      components: "ENGINE",
      summary: "Wrong vehicle.",
      products: [{ type: "Vehicle", productYear: "2021", productMake: "FORD", productModel: "ESCAPE" }],
    },
  ],
};

const recalls: RawRecallsResponse = {
  Count: 2,
  results: [
    {
      NHTSACampaignNumber: "22V000001",
      ReportReceivedDate: "11/03/2022",
      Component: "FUEL SYSTEM, GASOLINE:DELIVERY:INJECTORS",
      Summary: "Synthetic recall summary.",
      Consequence: "Synthetic consequence.",
      Remedy: "Dealers will repair. Call 1-800-555-0100.",
      Notes: "Owners may contact NHTSA.",
      Make: "FORD",
      Model: "ESCAPE",
      ModelYear: "2022",
    },
    { NHTSACampaignNumber: "21V000009", Make: "FORD", Model: "ESCAPE", ModelYear: "2021" },
  ],
};

describe("ingest: raw → clean snapshot", () => {
  const snap = buildSnapshot(vehicle, complaints, recalls, "2026-11-28T10:00:00Z");

  it("never copies vin, products, manufacturer, or Notes", () => {
    // (redaction.hits has a "vin" counter key; that's a count, not VIN data.)
    for (const c of snap.complaints) {
      expect(Object.keys(c)).not.toContain("vin");
      expect(Object.keys(c)).not.toContain("products");
      expect(Object.keys(c)).not.toContain("manufacturer");
    }
    for (const r of snap.recalls) expect(Object.keys(r)).not.toContain("notes");
    const json = JSON.stringify(snap);
    expect(json).not.toMatch(/Owners may contact/);
    expect(json).not.toContain("1FMCU9G6XNU");
  });

  it("redacts narratives and recall text", () => {
    const c = snap.complaints.find((x) => x.odi === "90000002");
    expect(c?.narrative).toBe("Engine stalled. Call me at [PHONE]. service advisor named [NAME] said wait.");
    expect(snap.recalls[0].remedy).toBe("Dealers will repair. Call [PHONE].");
    expect(snap.redaction.hits.phone).toBe(2);
    expect(snap.redaction.hits.name).toBe(1);
  });

  it("parses complaint dates as MM/DD and recall dates as DD/MM", () => {
    const c = snap.complaints.find((x) => x.odi === "90000002");
    expect(c?.incidentDate).toBe("2022-11-03");
    expect(snap.recalls[0].reportReceivedDate).toBe("2022-03-11");
  });

  it("maps groups and counts unmapped labels and unparsed dates", () => {
    expect(snap.complaints.find((x) => x.odi === "90000002")?.groups).toEqual(["FUEL", "ENGINE"]);
    expect(snap.metrics.unmappedLabelList).toEqual(["FLUX CAPACITOR"]);
    expect(snap.metrics.unparsedDates).toBe(1);
    expect(snap.complaints.find((x) => x.odi === "90000001")?.filedDate).toBeNull();
  });

  it("excludes records for a different vehicle and accounts for every raw record", () => {
    expect(snap.metrics.excludedComplaints).toBe(1);
    expect(snap.metrics.excludedRecalls).toBe(1);
    expect(snap.complaints.length + snap.metrics.excludedComplaints).toBe(snap.rawCounts.complaints);
    expect(snap.recalls.length + snap.metrics.excludedRecalls).toBe(snap.rawCounts.recalls);
  });

  it("sorts complaints by ODI number for determinism", () => {
    expect(snap.complaints.map((c) => c.odi)).toEqual(["90000001", "90000002"]);
  });
});
