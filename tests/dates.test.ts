import { describe, expect, it } from "vitest";
import {
  addDays,
  isoToDayNumber,
  monthKey,
  parseComplaintDate,
  parseRecallDate,
  quarterKey,
} from "@/lib/ingest/dates";

describe("dates: field-specific strict parsers (DATA_AND_SAFETY §2)", () => {
  it('recall "11/03/2022" is DD/MM/YYYY → 2022-03-11', () => {
    expect(parseRecallDate("11/03/2022")).toBe("2022-03-11");
  });

  it('complaint "11/03/2022" is MM/DD/YYYY → 2022-11-03', () => {
    expect(parseComplaintDate("11/03/2022")).toBe("2022-11-03");
  });

  it("parses the formats observed in live data", () => {
    expect(parseRecallDate("24/11/2021")).toBe("2021-11-24");
    expect(parseComplaintDate("11/23/2026")).toBe("2026-11-23");
  });

  it('rejects "31/02/2022" (impossible date) for recalls', () => {
    expect(parseRecallDate("31/02/2022")).toBeNull();
  });

  it("rejects day/month values that only fit the other format", () => {
    expect(parseComplaintDate("24/11/2021")).toBeNull(); // month 24
    expect(parseRecallDate("11/23/2026")).toBeNull(); // month 23
  });

  it.each(["", "   ", null, undefined, "2022-03-11", "1/3/2022", "11/03/22", "11-03-2022", "aa/bb/cccc"])(
    "returns null for %j (no loose fallback)",
    (raw) => {
      expect(parseComplaintDate(raw as string)).toBeNull();
      expect(parseRecallDate(raw as string)).toBeNull();
    },
  );

  it("handles leap years strictly", () => {
    expect(parseComplaintDate("02/29/2024")).toBe("2024-02-29");
    expect(parseComplaintDate("02/29/2023")).toBeNull();
    expect(parseRecallDate("29/02/2024")).toBe("2024-02-29");
  });

  it("trims surrounding whitespace only", () => {
    expect(parseComplaintDate(" 11/03/2022 ")).toBe("2022-11-03");
  });
});

describe("dates: pure helpers", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDays("2021-11-24", 60)).toBe("2022-01-23");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("computes month and quarter keys", () => {
    expect(monthKey("2022-03-11")).toBe("2022-03");
    expect(quarterKey("2022-03-31")).toBe("2022-Q1");
    expect(quarterKey("2022-04-01")).toBe("2022-Q2");
    expect(quarterKey("2022-12-01")).toBe("2022-Q4");
  });

  it("day numbers are consistent", () => {
    expect(isoToDayNumber("1970-01-02")).toBe(1);
    expect(isoToDayNumber("2022-03-11") - isoToDayNumber("2022-03-01")).toBe(10);
  });
});
