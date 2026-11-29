import { describe, expect, it } from "vitest";
import { groupOverview, incidentCounts } from "@/lib/defectMath/incidents";
import { checkPostRemedy, mentionsRecallRepair } from "@/lib/defectMath/postRemedy";
import { checkScope } from "@/lib/defectMath/scope";
import { busiestWindow, checkSignalShape, monthlyBuckets } from "@/lib/defectMath/signalShape";
import { complaint, recall, series, vehicle } from "./helpers/fixtures";

describe("incidents", () => {
  it("counts crash/fire flags and sums injuries/deaths", () => {
    const c = [
      complaint("2022-01-01", ["FUEL"], { crash: true, injuries: 2 }),
      complaint("2022-01-02", ["FUEL"], { fire: true, deaths: 1 }),
      complaint("2022-01-03", ["FUEL"]),
    ];
    expect(incidentCounts(c)).toEqual({ complaints: 3, crash: 1, fire: 1, injuries: 2, deaths: 1 });
  });

  it("overview counts each complaint once per group and sorts by complaints", () => {
    const v = vehicle(2022, [complaint("2022-01-01", ["FUEL", "ENGINE"]), complaint("2022-01-02", ["FUEL"])], [
      recall("22V000001", "2022-01-01", ["ENGINE"]),
    ]);
    const rows = groupOverview(v);
    expect(rows.map((r) => [r.group, r.complaints, r.recalls])).toEqual([
      ["FUEL", 2, 0],
      ["ENGINE", 1, 1],
    ]);
  });
});

describe("check A: recall scope gap", () => {
  const covered = vehicle(2021, series(3, "2021-01-01", 30), [recall("21V000001", "2021-06-01")]);

  it("flags an uncovered vehicle at exactly the threshold (10)", () => {
    const base = vehicle(2022, series(10, "2022-01-01", 10));
    const r = checkScope(base, [covered], "FUEL");
    expect(r.flagged).toBe(true);
    expect(r.label).toBe("Base vehicle outside recall coverage");
    expect(r.numbers.largestGapComplaints).toBe(10);
    expect(r.evidence.odis).toHaveLength(10);
  });

  it("does not flag one below the threshold (9)", () => {
    const base = vehicle(2022, series(9, "2022-01-01", 10));
    expect(checkScope(base, [covered], "FUEL").flagged).toBe(false);
  });

  it("flags an uncovered adjacent year when the base is covered", () => {
    const base = vehicle(2022, series(4, "2022-01-01", 10), [recall("22V000001", "2022-03-01")]);
    const adj = vehicle(2023, series(12, "2023-01-01", 10));
    const r = checkScope(base, [adj], "FUEL");
    expect(r.flagged).toBe(true);
    expect(r.label).toBe("Uncovered: 2023 Ford Escape");
  });

  it("does not flag A1 when no examined vehicle has a recall (base below the A2 minimum)", () => {
    const base = vehicle(2022, series(30, "2022-01-01", 5));
    const adj = vehicle(2023, series(30, "2023-01-01", 5));
    const r = checkScope(base, [adj], "FUEL");
    expect(r.flagged).toBe(false);
    expect(r.label).toBe("No recall for this component in examined vehicles");
  });

  it("A2: flags 'no recall covers this component' at 50 base complaints with no recall anywhere", () => {
    const base = vehicle(2018, series(50, "2018-01-01", 7));
    const adj = vehicle(2017, series(40, "2017-01-01", 7));
    const r = checkScope(base, [adj], "FUEL");
    expect(r.flagged).toBe(true);
    expect(r.label).toBe("No recall covers this component");
    expect(r.detail.rule).toBe("A2_NO_RECALL");
    expect(r.numbers.largestGapComplaints).toBe(50);
  });

  it("A2: does not flag at 49 base complaints", () => {
    const base = vehicle(2018, series(49, "2018-01-01", 7));
    expect(checkScope(base, [], "FUEL").flagged).toBe(false);
  });

  it("ignores recalls for other groups", () => {
    const otherGroupRecall = vehicle(2021, [], [recall("21V000002", "2021-01-01", ["BRAKES"])]);
    const base = vehicle(2022, series(20, "2022-01-01", 5));
    expect(checkScope(base, [otherGroupRecall], "FUEL").flagged).toBe(false);
  });
});

describe("check B: after the fix (tuned: post-remedy complaints that mention a recall repair)", () => {
  // Recall reported 2022-01-01 → remedy available 2022-03-02 (+60 days).
  const rec = recall("22V000010", "2022-01-01");
  const MENTION = "The recall repair was performed but the engine stalled again.";
  const mentioning = (n: number, start: string) => series(n, start, 7).map((c) => ({ ...c, narrative: MENTION }));

  it("counts only complaints filed strictly after the remedy date that mention a recall repair", () => {
    const onDate = { ...complaint("2022-03-02"), narrative: MENTION };
    const plainAfter = series(20, "2022-03-03", 3); // after, but no recall-repair mention
    const r = checkPostRemedy(vehicle(2022, [onDate, ...plainAfter, ...mentioning(10, "2022-03-03")], [rec]), "FUEL", null);
    expect(r.numbers.filedAfterRemedy).toBe(30);
    expect(r.numbers.afterRemedyMentioningRepair).toBe(10);
    expect(r.flagged).toBe(true); // exactly POST_REMEDY_MIN = 10
    expect(r.detail.topRemedyAvailableDate).toBe("2022-03-02");
  });

  it("does not flag at 9 mentioning complaints, however many plain complaints follow", () => {
    const r = checkPostRemedy(vehicle(2022, [...mentioning(9, "2022-04-01"), ...series(200, "2022-04-01", 1)], [rec]), "FUEL", []);
    expect(r.flagged).toBe(false);
    expect(r.numbers.verifiedRecurrenceQuotes).toBe(0);
  });

  it("flags on B2 alone with 2 verified recurrence quotes in the group", () => {
    const cs = series(2, "2022-01-05", 3);
    const r = checkPostRemedy(vehicle(2022, cs, [rec]), "FUEL", cs.map((c) => c.odi));
    expect(r.numbers.afterRemedyMentioningRepair).toBe(0);
    expect(r.numbers.verifiedRecurrenceQuotes).toBe(2);
    expect(r.flagged).toBe(true);
  });

  it("ignores verified quotes for complaints outside the group", () => {
    const outside = complaint("2022-05-01", ["BRAKES"]);
    const r = checkPostRemedy(vehicle(2022, [outside], [rec]), "FUEL", [outside.odi, outside.odi]);
    expect(r.numbers.verifiedRecurrenceQuotes).toBe(0);
    expect(r.flagged).toBe(false);
  });

  it("reports the recall with the most recall-repair mentions after its remedy date", () => {
    const late = recall("22V000020", "2022-06-01"); // remedy 2022-07-31
    const cs = mentioning(12, "2022-04-01"); // Apr 1 .. Jun 17: after the early remedy, before the late one
    const r = checkPostRemedy(vehicle(2022, cs, [late, rec]), "FUEL", null);
    expect(r.label).toBe("Complaints continue after remedy (22V000010)");
    expect(r.numbers.afterRemedyMentioningRepair).toBe(12);
  });

  it("returns a no-recall outcome when the group has no recall", () => {
    const r = checkPostRemedy(vehicle(2022, series(10, "2022-01-01", 7), []), "FUEL", null);
    expect(r.flagged).toBe(false);
    expect(r.label).toBe("No recall for this component");
  });

  it("marks B2 as not run when the Reader has not run", () => {
    const r = checkPostRemedy(vehicle(2022, [], [rec]), "FUEL", null);
    expect(r.detail.b2Status).toBe("reader_not_run");
    expect(r.numbers.verifiedRecurrenceQuotes).toBeUndefined();
  });

  it("keyword rule needs both a recall word and a repair word", () => {
    expect(mentionsRecallRepair("The recall repair was performed and it failed again")).toBe(true);
    expect(mentionsRecallRepair("There is an open recall")).toBe(false);
    expect(mentionsRecallRepair("They replaced the pump")).toBe(false);
  });
});

describe("check C: signal shape", () => {
  it("buckets by month and finds the busiest 42-day window (inclusive)", () => {
    const dates = ["2022-01-01", "2022-02-11", "2022-02-12", "2022-05-01"];
    expect(monthlyBuckets(dates)).toEqual([
      { month: "2022-01", count: 1 },
      { month: "2022-02", count: 2 },
      { month: "2022-05", count: 1 },
    ]);
    // 2022-01-01 + 41 days = 2022-02-11 → window [Jan 1, Feb 11] holds 2; [Feb 11, Mar 24] holds 2.
    expect(busiestWindow(dates, 42)).toEqual({ start: "2022-01-01", count: 2 });
  });

  it("classifies sustained at exactly 6 active months across 3 quarters", () => {
    const cs = series(6, "2022-01-15", 30); // Jan..Jun = 6 months, Q1+Q2 = 2 quarters
    expect(checkSignalShape(vehicle(2022, cs), "FUEL").label).toBe("Mixed");
    const cs3 = series(6, "2022-02-15", 30); // Feb..Jul → Q1,Q2,Q3
    const r = checkSignalShape(vehicle(2022, cs3), "FUEL");
    expect(r.numbers).toMatchObject({ activeMonths: 6, activeQuarters: 3 });
    // Tuned: sustained flags only with at least SUSTAINED_MIN_COMPLAINTS (15).
    expect(r.flagged).toBe(false);
    expect(r.label).toBe("Sustained, below the minimum count");
  });

  it("flags sustained at exactly 15 complaints, not at 14", () => {
    const fifteen = checkSignalShape(vehicle(2022, series(15, "2022-02-15", 12)), "FUEL");
    expect(fifteen.label).toBe("Sustained");
    expect(fifteen.flagged).toBe(true);
    const fourteen = checkSignalShape(vehicle(2022, series(14, "2022-02-15", 13)), "FUEL");
    expect(fourteen.flagged).toBe(false);
  });

  it("does not call 5 active months sustained", () => {
    const r = checkSignalShape(vehicle(2022, series(5, "2022-02-15", 45)), "FUEL");
    expect(r.flagged).toBe(false);
  });

  it("classifies a spike: ≥ half in the busiest window and fewer than 4 active months", () => {
    const burst = series(6, "2022-03-01", 2); // all in March
    const tail = [complaint("2022-05-10"), complaint("2022-06-10")];
    const r = checkSignalShape(vehicle(2022, [...burst, ...tail]), "FUEL");
    expect(r.label).toBe("Spike");
    expect(r.flagged).toBe(false);
    expect(r.numbers.busiestWindowComplaints).toBe(6);
  });

  it("marks a spike recall-aligned when it starts within 45 days after a recall report", () => {
    const burst = series(6, "2022-03-01", 2);
    const aligned = checkSignalShape(vehicle(2022, burst, [recall("22V000030", "2022-01-15")]), "FUEL");
    expect(aligned.label).toBe("Spike (recall-aligned)"); // 45 days exactly
    const notAligned = checkSignalShape(vehicle(2022, burst, [recall("22V000031", "2022-01-14")]), "FUEL");
    expect(notAligned.label).toBe("Spike"); // 46 days
  });

  it("excludes complaints without a parsed filing date and reports no data when empty", () => {
    const r = checkSignalShape(vehicle(2022, [complaint(null)]), "FUEL");
    expect(r.label).toBe("No data");
    expect(r.flagged).toBe(false);
  });

  it("is deterministic for identical input", () => {
    const v = vehicle(2022, series(20, "2021-01-01", 23));
    expect(checkSignalShape(v, "FUEL")).toEqual(checkSignalShape(v, "FUEL"));
  });
});
