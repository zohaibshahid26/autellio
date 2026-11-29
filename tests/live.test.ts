// Any-car search and live NHTSA data (ARCHITECTURE §6 path 2): fetch, clean, redact, cache, retry, and the
// search and quick-check handlers. A fake NHTSA with synthetic records ("synthetic": true); no network.
import { describe, expect, it } from "vitest";
import { handleQuickCheck, handleVehicles, type CarSearchDeps } from "@/lib/api/carSearch";
import { LiveNhtsa, normalizeVehicle, uniqueNames } from "@/lib/nhtsa/live-core";
import { SlidingWindowLimiter } from "@/lib/ratelimit";

const YEAR = 2020;

/** Synthetic NHTSA: the 2020 TESTMAKE SEDAN has two fuel complaints (one with a phone number) and one recall. */
function fakeNhtsa() {
  const calls: string[] = [];
  const fetchJson = async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const year = Number(u.searchParams.get("modelYear"));
    const product = (y: number) => [{ type: "Vehicle", productYear: String(y), productMake: "TESTMAKE", productModel: "SEDAN" }];
    if (u.pathname.endsWith("/complaintsByVehicle")) {
      if (year !== YEAR && year !== YEAR - 1) return { count: 0, results: [] };
      return {
        count: 2,
        results: [
          { odiNumber: 91000001 + year, dateComplaintFiled: "03/01/2021", components: "FUEL/PROPULSION SYSTEM", summary: "Engine stalled on the highway. Call me at (555) 013-2468.", vin: "1TESTVIN000", products: product(year) },
          { odiNumber: 92000001 + year, dateComplaintFiled: "04/01/2021", components: "FUEL/PROPULSION SYSTEM", summary: "Car lost power while merging.", products: product(year) },
        ],
      };
    }
    if (u.pathname.endsWith("/recallsByVehicle")) {
      if (year !== YEAR) return { Count: 0, results: [] };
      return { Count: 1, results: [{ NHTSACampaignNumber: "20V000000", ReportReceivedDate: "01/02/2020", Component: "FUEL SYSTEM, GASOLINE:DELIVERY", Summary: "Fuel pump may fail.", Consequence: "Stall.", Remedy: "Replace pump.", Make: "TESTMAKE", Model: "SEDAN", ModelYear: String(year) }] };
    }
    if (u.pathname.endsWith("/makes")) return { results: [{ make: "testmake" }, { make: "TESTMAKE" }, { make: "MAKE/WITH SLASH" }, { make: "ALPHA" }] };
    if (u.pathname.endsWith("/models")) return { results: [{ model: "SEDAN" }, { model: "SEDAN" }, { model: "COUPE" }] };
    if (u.pathname.includes("/GetModelsForMakeYear/")) return { Results: [{ Model_Name: "Wagon" }, { Model_Name: "Sedan" }] };
    throw new Error("unexpected " + url);
  };
  return { calls, live: new LiveNhtsa(fetchJson, () => Date.parse("2026-11-29T12:00:00Z"), async () => {}) };
}

describe("live NHTSA client", () => {
  it("cleans and redacts like the bundled snapshots: VIN dropped, phone redacted", async () => {
    const { live } = fakeNhtsa();
    const v = await live.vehicle({ make: "TESTMAKE", model: "SEDAN", modelYear: YEAR });
    expect(v?.data.complaints).toHaveLength(2);
    expect(JSON.stringify(v)).not.toContain("1TESTVIN000");
    expect(v?.data.complaints.map((c) => c.narrative).join(" ")).toContain("[PHONE]");
    expect(v?.data.complaints[0].groups).toContain("FUEL");
    expect(v?.fetchedAt).toBe("2026-11-29");
  });

  it("fetches each car-year once, shares concurrent requests, and serves peek() from the cache", async () => {
    const { live, calls } = fakeNhtsa();
    const car = { make: "TESTMAKE", model: "SEDAN", modelYear: YEAR };
    await Promise.all([live.vehicle(car), live.vehicle(car)]);
    expect(calls.filter((c) => c.includes("complaintsByVehicle"))).toHaveLength(1);
    expect(live.peek(car)?.data.recalls).toHaveLength(1);
    expect(live.peek({ ...car, modelYear: 2001 })).toBeNull();
  });

  it("family() returns the car first plus only the adjacent years NHTSA has data for", async () => {
    const { live } = fakeNhtsa();
    const fam = await live.family({ make: "TESTMAKE", model: "SEDAN", modelYear: YEAR });
    expect(fam?.map((f) => f.data.vehicle.modelYear)).toEqual([YEAR, YEAR - 1]);
    expect(await live.family({ make: "TESTMAKE", model: "SEDAN", modelYear: 2010 })).toBeNull();
  });

  it("retries a failing request at most twice, then gives up", async () => {
    let n = 0;
    const live = new LiveNhtsa(async () => {
      n++;
      throw new Error("down");
    }, Date.now, async () => {});
    await expect(live.vehicle({ make: "X1", model: "Y1", modelYear: YEAR })).rejects.toThrow();
    expect(n).toBe(6); // complaints + recalls, 3 attempts each
  });

  it("lists only names the app can investigate, de-duplicated and sorted", () => {
    expect(uniqueNames(["testmake", "TESTMAKE", "MAKE/WITH SLASH", "ALPHA", undefined])).toEqual(["ALPHA", "TESTMAKE"]);
    expect(normalizeVehicle(" ford ", "cr-v", 2018, 2026)).toEqual({ make: "FORD", model: "CR-V", modelYear: 2018 });
    expect(normalizeVehicle("FORD", "<script>", 2018, 2026)).toBeNull();
    expect(normalizeVehicle("FORD", "ESCAPE", 1980, 2026)).toBeNull();
  });
});

function deps(over: Partial<CarSearchDeps> = {}): CarSearchDeps {
  const { live } = fakeNhtsa();
  return {
    isEnabled: () => true,
    limiter: new SlidingWindowLimiter(60, 60_000),
    makes: (y) => live.makes(y),
    models: (y, m) => live.models(y, m),
    bundled: () => null,
    bundledOthers: () => [],
    bundledDate: () => "2026-11-28",
    liveFamily: (v) => live.family(v),
    now: () => new Date("2026-11-29T12:00:00Z"),
    ...over,
  };
}
const get = (path: string) => new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": "203.0.113.9" } });

describe("GET /api/vehicles", () => {
  it("lists years, then makes, then models", async () => {
    const years = (await (await handleVehicles(get("/api/vehicles"), deps())).json()) as { years: number[] };
    expect(years.years[0]).toBe(2027);
    expect(years.years.at(-1)).toBe(1995);
    expect(await (await handleVehicles(get("/api/vehicles?year=2020"), deps())).json()).toMatchObject({ makes: ["ALPHA", "TESTMAKE"] });
    // Merged with NHTSA's full vPIC catalogue: WAGON has no complaints-list entry but is still offered.
    expect(await (await handleVehicles(get("/api/vehicles?year=2020&make=TESTMAKE"), deps())).json()).toMatchObject({ models: ["COUPE", "SEDAN", "WAGON"] });
  });

  it("rejects bad input and says so when search is switched off", async () => {
    expect((await handleVehicles(get("/api/vehicles?year=1800"), deps())).status).toBe(400);
    const off = await handleVehicles(get("/api/vehicles?year=2020"), deps({ isEnabled: () => false }));
    expect(off.status).toBe(503);
    expect((await off.json()).code).toBe("DATA_UNAVAILABLE");
  });
});

describe("GET /api/quick-check", () => {
  it("checks a searched car from live data, compared with its adjacent years", async () => {
    const res = await handleQuickCheck(get("/api/quick-check?year=2020&make=testmake&model=sedan"), deps());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("live");
    expect(body.vehicle).toEqual({ make: "TESTMAKE", model: "SEDAN", modelYear: 2020 });
    expect(body.report.parts.map((p: { group: string }) => p.group)).toContain("FUEL");
    expect(body.report.comparedWith.length).toBeGreaterThanOrEqual(1);
  });

  it("serves bundled cars without the network, even with live search off", async () => {
    let fetched = false;
    const bundledCar = (await fakeNhtsa().live.vehicle({ make: "TESTMAKE", model: "SEDAN", modelYear: YEAR }))!.data;
    const res = await handleQuickCheck(
      get("/api/quick-check?year=2020&make=TESTMAKE&model=SEDAN"),
      deps({ isEnabled: () => false, bundled: () => bundledCar, liveFamily: async () => ((fetched = true), null) }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe("bundled");
    expect(fetched).toBe(false);
  });

  it("404 when NHTSA has nothing for the car, 400 for a bad name", async () => {
    expect((await handleQuickCheck(get("/api/quick-check?year=2010&make=TESTMAKE&model=SEDAN"), deps())).status).toBe(404);
    expect((await handleQuickCheck(get("/api/quick-check?year=2020&make=%3Cb%3E&model=X"), deps())).status).toBe(400);
  });
});
