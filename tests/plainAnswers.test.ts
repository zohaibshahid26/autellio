// Plain-language answers (DESIGN §6.17): built by code from the recorded case files, never by a model.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { QUESTIONS, complaintsByPart, plainAnswers, relatedCars } from "@/lib/client/plainAnswers";
import type { CaseFile } from "@/lib/events/types";

const load = (id: string) => (JSON.parse(readFileSync(join(process.cwd(), "data", "replays", `${id}.json`), "utf8")) as { caseFile: CaseFile }).caseFile;

describe("plain answers over the recorded cases", () => {
  it("Escape fuel: recall covers it, complaints continue after the fix, lasting", () => {
    const [a, b, c] = plainAnswers(load("ford-escape-2022-fuel"));
    expect(a).toMatchObject({ check: "A", question: QUESTIONS.A, answer: "Yes", tone: "ok" });
    expect(a.sentence).toBe("3 of the 4 vehicles we checked have a recall for the fuel system, and no uncovered vehicle stands out.");
    expect(b).toMatchObject({ answer: "Complaints continue", tone: "concern" });
    expect(b.sentence).toBe("After the fix became available, owners filed 89 complaints; 62 of them mention a recall repair.");
    expect(c).toMatchObject({ answer: "Lasting", tone: "concern" });
    expect(c.sentence).toBe("Complaints arrived in 28 different months, so this isn't a one-off burst.");
  });

  it("CR-V engine: no recall despite hundreds of complaints", () => {
    const [a, b, c] = plainAnswers(load("honda-crv-2018-engine"));
    expect(a).toMatchObject({ answer: "No", tone: "concern" });
    expect(a.sentence).toBe("None of the 3 vehicles we checked has a recall for the engine, yet owners filed 545 complaints about it.");
    expect(b).toMatchObject({ answer: "No fix to check", tone: "unknown" });
    expect(c.answer).toBe("Lasting");
  });

  it("Mazda control: every answer is cautious", () => {
    const answers = plainAnswers(load("mazda-cx30-2022-control"));
    expect(answers.map((x) => x.tone)).toEqual(["unknown", "unknown", "unknown"]);
    expect(answers[2].sentence).toBe("Only 9 dated complaints, spread over 8 months. That's too few to call a pattern.");
  });

  it("every number in a sentence appears in that check's code-computed numbers (no invented figures)", () => {
    for (const id of ["ford-escape-2022-fuel", "honda-crv-2018-engine", "mazda-cx30-2022-control"]) {
      const cf = load(id);
      for (const ans of plainAnswers(cf)) {
        const check = [...cf.checks].reverse().find((c) => c.check === ans.check && c.vehicle.modelYear === cf.vehicle.modelYear && c.vehicle.model === cf.vehicle.model)!;
        const allowed = new Set(Object.values(check.numbers).map(String));
        for (const num of ans.sentence.match(/\d[\d,]*/g) ?? []) expect(allowed.has(num.replace(/,/g, ""))).toBe(true);
        expect(ans.sentence).not.toMatch(/%|defect|caus|failed|didn't work|dangerous/i);
      }
    }
  });
});

describe("owner charts data", () => {
  it("complaints by part come from the overview counts, focus part marked, largest first", () => {
    const parts = complaintsByPart(load("ford-escape-2022-fuel"));
    expect(parts[0]).toEqual({ name: "Fuel system", count: 90, focus: true });
    expect(parts.filter((p) => p.focus)).toHaveLength(1);
    for (let i = 1; i < parts.length; i++) expect(parts[i - 1].count).toBeGreaterThanOrEqual(parts[i].count);
    expect(parts.some((p) => /Injuries|Deaths/.test(p.name))).toBe(false);
  });

  it("related cars list the base vehicle first with recall coverage", () => {
    const cars = relatedCars(load("ford-escape-2022-fuel"));
    expect(cars[0]).toMatchObject({ vehicle: "2022 Ford Escape", complaints: 90, covered: true, base: true });
    expect(cars.length).toBe(4);
    expect(relatedCars(load("honda-crv-2018-engine")).every((c) => !c.covered)).toBe(true);
  });
});
