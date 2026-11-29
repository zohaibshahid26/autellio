import { describe, expect, it } from "vitest";
import { containsRedactionToken, redact, totalHits, truncate } from "@/lib/ingest/redact";

// DATA_AND_SAFETY §5 required cases. All inputs are synthetic.
const CASES: [id: string, input: string, expected: string][] = [
  ["R1", "Call me at (555) 013-2468 please", "Call me at [PHONE] please"],
  ["R2", "email jdoe.test@example.com for info", "email [EMAIL] for info"],
  ["R3", "VIN 1FMCU9G60NUA00000 was checked", "VIN [VIN] was checked"],
  ["R4", "I live at 1200 Maple Grove Ave in town", "I live at [ADDRESS] in town"],
  ["R5", "Springfield, IL 62704", "Springfield, [ADDRESS]"],
  ["R6", "service advisor named Jordan Testperson said", "service advisor named [NAME] said"],
  ["R7", "Mr. Sample told me to wait", "[NAME] told me to wait"],
  ["R8", "Thank you, Alex Example", "Thank you, [NAME]"],
  ["R9", "Claim number 123456789 was denied", "Claim number [ID] was denied"],
  ["R10", "at 45,000 miles the engine stalled", "at 45,000 miles the engine stalled"],
  ["R11", "the car has 1234567 miles", "the car has 1234567 miles"],
  ["R12", "THE CONTACT OWNS A 2022 FORD ESCAPE", "THE CONTACT OWNS A 2022 FORD ESCAPE"],
  ["R13", "the advisor said wait", "the advisor said wait"],
  ["R13b", "This is Ford's problem", "This is Ford's problem"],
  ["R13c", "thank you so much", "thank you so much"],
  ["R14", "visit www.example.com/recall", "visit [URL]"],
];

describe("redact: required cases R1–R14 (+R13b, R13c)", () => {
  it.each(CASES)("%s", (_id, input, expected) => {
    expect(redact(input).text).toBe(expected);
  });
});

describe("redact: R15 idempotence", () => {
  it.each(CASES)("%s is idempotent", (_id, input) => {
    const once = redact(input).text;
    const twice = redact(once);
    expect(twice.text).toBe(once);
    expect(totalHits(twice.hits)).toBe(0);
  });
});

describe("redact: hit counting and unchanged text", () => {
  it("counts each redaction kind", () => {
    const r = redact("Mr. Sample, (555) 013-2468, jdoe.test@example.com, VIN 1FMCU9G60NUA00000");
    expect(r.hits).toMatchObject({ name: 1, phone: 1, email: 1, vin: 1 });
  });

  it("clean text reports zero hits", () => {
    expect(totalHits(redact("The engine stalled at 45 mph on the highway.").hits)).toBe(0);
  });

  it("collapses whitespace and normalizes", () => {
    expect(redact("  engine\n\n stalled\t again ").text).toBe("engine stalled again");
  });

  it("keeps NHTSA XXX masks as they are", () => {
    expect(redact("the dealer XXX said").text).toBe("the dealer XXX said");
  });

  it("keeps URL trailing punctuation outside the token", () => {
    expect(redact("see https://example.com/a.").text).toBe("see [URL].");
  });

  it("uses extra stop words for the case's make and model", () => {
    expect(redact("this is Kona trouble", { extraStopWords: ["HYUNDAI", "KONA"] }).text).toBe(
      "this is Kona trouble",
    );
    expect(redact("this is Kona trouble").text).toBe("this is [NAME] trouble");
  });

  it("does not treat mileage or a model year as an ID", () => {
    expect(redact("at 120000 mi the light came on in 2022").text).toBe("at 120000 mi the light came on in 2022");
  });

  it("does not flag a state code followed by mileage", () => {
    expect(redact("drove to Austin, TX 30000 miles").text).toBe("drove to Austin, TX 30000 miles");
  });

  // Regressions found by inspecting Phase 1 snapshots (synthetic re-creations).
  it("redacts addresses with a compass letter and an ordinal street", () => {
    expect(redact("the dealer at 525 N 16th St, Sacramento, CA 95811 said").text).toBe(
      "the dealer at [ADDRESS], Sacramento, [ADDRESS] said",
    );
  });

  it("redacts all-caps street addresses", () => {
    expect(redact("DEALER LOCATED AT 27550 MAPLEWOOD AVE, SPRINGFIELD").text).toBe(
      "DEALER LOCATED AT [ADDRESS], SPRINGFIELD",
    );
  });

  it("keeps all-caps speed phrases that end in HWY", () => {
    expect(redact("STALLED AT 65 MPH ON THE HWY").text).toBe("STALLED AT 65 MPH ON THE HWY");
    expect(redact("STALLED AT 650 MPH ON THE HIGHWAY").text).toBe("STALLED AT 650 MPH ON THE HIGHWAY");
  });

  it("does not read a model year + trim as a street address", () => {
    expect(redact("THE 2024 FORD ESCAPE ST STALLED").text).toBe("THE 2024 FORD ESCAPE ST STALLED");
    expect(redact("my 2024 Ford Escape St stalled").text).toBe("my 2024 Ford Escape St stalled");
  });

  it("keeps hyphenated part numbers intact", () => {
    expect(redact("replaced part LJ6Z-1234567-B and LJ6Z-7654321-AA").text).toBe(
      "replaced part LJ6Z-1234567-B and LJ6Z-7654321-AA",
    );
  });

  it("does not redact 17-letter all-caps words without digits", () => {
    expect(redact("ABCDEFGHJKLMNPRST").text).toBe("ABCDEFGHJKLMNPRST");
  });
});

describe("redact helpers", () => {
  it("truncates at a word boundary with an ellipsis", () => {
    const t = truncate("one two three four five six seven", 20);
    expect(t.length).toBeLessThanOrEqual(20);
    expect(t.endsWith("…")).toBe(true);
    expect(truncate("short", 20)).toBe("short");
  });

  it("detects redaction tokens", () => {
    expect(containsRedactionToken("advisor [NAME] said")).toBe(true);
    expect(containsRedactionToken("advisor said")).toBe(false);
  });
});
