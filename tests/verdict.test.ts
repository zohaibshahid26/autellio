import { describe, expect, it } from "vitest";
import { VERDICT_RANK, ceilingVerdict, computeVerdict, type VerdictObjection } from "@/lib/defectMath/verdict";

const flaggedB = [
  { check: "A" as const, flagged: false },
  { check: "B" as const, flagged: true },
  { check: "C" as const, flagged: false },
];
const noneFlagged = flaggedB.map((c) => ({ ...c, flagged: false }));

describe("verdict ceiling (SPEC §7.4)", () => {
  it("review needs a flag and at least 15 group complaints", () => {
    expect(ceilingVerdict({ checks: flaggedB, groupComplaints: 15 }).ceiling).toBe("WARRANTS_ENGINEERING_REVIEW");
    expect(ceilingVerdict({ checks: flaggedB, groupComplaints: 14 }).ceiling).toBe("WATCH");
  });

  it("signal shape alone caps at WATCH (tuned rule: review needs A or B)", () => {
    const cOnly = [
      { check: "A" as const, flagged: false },
      { check: "B" as const, flagged: false },
      { check: "C" as const, flagged: true },
    ];
    expect(ceilingVerdict({ checks: cOnly, groupComplaints: 500 }).ceiling).toBe("WATCH");
    const aAndC = cOnly.map((c) => (c.check === "A" ? { ...c, flagged: true } : c));
    expect(ceilingVerdict({ checks: aAndC, groupComplaints: 500 }).ceiling).toBe("WARRANTS_ENGINEERING_REVIEW");
  });

  it("no flags → insufficient evidence", () => {
    expect(ceilingVerdict({ checks: noneFlagged, groupComplaints: 500 }).ceiling).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("no completed checks → insufficient evidence", () => {
    expect(ceilingVerdict({ checks: [], groupComplaints: 100 }).ceiling).toBe("INSUFFICIENT_EVIDENCE");
    expect(ceilingVerdict({ checks: flaggedB, groupComplaints: 100, noCompletedChecks: true }).ceiling).toBe(
      "INSUFFICIENT_EVIDENCE",
    );
  });
});

describe("verdict downgrades (AGENTS §2 step 13)", () => {
  const base = { checks: flaggedB, groupComplaints: 40 };

  it("an unresolved high objection caps at WATCH and is recorded", () => {
    const r = computeVerdict({ ...base, objections: [{ id: "O1", severity: "high", resolved: false }] });
    expect(r.level).toBe("WATCH");
    expect(r.downgradedBy).toEqual(["O1"]);
  });

  it("a resolved high objection still caps at WATCH (qualifying the brief doesn't validate the flag)", () => {
    const r = computeVerdict({ ...base, objections: [{ id: "O1", severity: "high", resolved: true }] });
    expect(r.level).toBe("WATCH");
    expect(r.downgradedBy).toEqual(["O1"]);
    expect(r.reasons).toContain("High-severity Skeptic objection raised");
  });

  it("without any high objection, review is still reachable (resolved mediums and lows don't downgrade)", () => {
    const r = computeVerdict({
      ...base,
      objections: [
        { id: "O1", severity: "medium", resolved: true },
        { id: "O2", severity: "medium", resolved: false },
        { id: "O3", severity: "low", resolved: false },
      ],
    });
    expect(r.level).toBe("WARRANTS_ENGINEERING_REVIEW");
    expect(r.downgradedBy).toEqual([]);
  });

  it("more than 2 unresolved mediums cap at WATCH; exactly 2 do not", () => {
    const m = (id: string): VerdictObjection => ({ id, severity: "medium", resolved: false });
    expect(computeVerdict({ ...base, objections: [m("O1"), m("O2")] }).level).toBe("WARRANTS_ENGINEERING_REVIEW");
    expect(computeVerdict({ ...base, objections: [m("O1"), m("O2"), m("O3")] }).level).toBe("WATCH");
  });

  it("an empty brief caps at WATCH", () => {
    expect(computeVerdict({ ...base, briefEmpty: true }).level).toBe("WATCH");
  });

  it("property: the verdict is never above the code ceiling, for many random objection sets", () => {
    // Deterministic pseudo-random generator so the test is reproducible.
    let seed = 42;
    const rand = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
    const severities = ["low", "medium", "high"] as const;
    for (let i = 0; i < 500; i++) {
      const checks = (["A", "B", "C"] as const).map((check) => ({ check, flagged: rand() < 0.4 }));
      const objections = Array.from({ length: Math.floor(rand() * 7) }, (_, k) => ({
        id: `O${k}`,
        severity: severities[Math.floor(rand() * 3)],
        resolved: rand() < 0.5,
      }));
      const input = { checks, groupComplaints: Math.floor(rand() * 60), objections, briefEmpty: rand() < 0.1 };
      const r = computeVerdict(input);
      expect(VERDICT_RANK[r.level]).toBeLessThanOrEqual(VERDICT_RANK[r.ceiling]);
      expect(r.ceiling).toBe(ceilingVerdict(input).ceiling);
    }
  });
});
