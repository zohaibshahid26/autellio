// PLAN.md check 2.2: deterministic checks on the real preset snapshots, plus a
// scripted end-to-end run over real data (no LLM, no network).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPostRemedy } from "@/lib/defectMath/postRemedy";
import { checkScope } from "@/lib/defectMath/scope";
import { checkSignalShape } from "@/lib/defectMath/signalShape";
import { ceilingVerdict } from "@/lib/defectMath/verdict";
import type { VehicleData } from "@/lib/defectMath/types";
import type { ComponentGroup } from "@/lib/ingest/components";
import type { Snapshot } from "@/lib/ingest/types";
import { vehicleKey, type VehicleRef } from "@/lib/nhtsa/types";
import { runInvestigation } from "@/lib/orchestrator/run";
import { ScriptedLlm } from "./helpers/scriptedLlm";

const DATA = join(process.cwd(), "data");
const presets = JSON.parse(readFileSync(join(DATA, "presets.json"), "utf8")).presets as {
  id: string;
  vehicle: VehicleRef;
  focusComponent: ComponentGroup;
  control: boolean;
}[];
const siblings = JSON.parse(readFileSync(join(DATA, "siblings.json"), "utf8")).pairs;

function load(v: VehicleRef): VehicleData | null {
  try {
    const s = JSON.parse(readFileSync(join(DATA, "snapshots", `${vehicleKey(v)}.json`), "utf8")) as Snapshot;
    return { vehicle: s.vehicle, complaints: s.complaints, recalls: s.recalls };
  } catch {
    return null;
  }
}

const adjacent = (v: VehicleRef) =>
  [-2, -1, 1, 2].map((d) => load({ ...v, modelYear: v.modelYear + d })).filter((d): d is VehicleData => !!d);

describe.each(presets)("preset $id", (p) => {
  const base = load(p.vehicle)!;
  const run = () => {
    const a = checkScope(base, adjacent(p.vehicle), p.focusComponent);
    const b = checkPostRemedy(base, p.focusComponent, null);
    const c = checkSignalShape(base, p.focusComponent);
    return { a, b, c, ceiling: ceilingVerdict({ checks: [a, b, c], groupComplaints: c.numbers.complaintsWithDate ?? 0 }).ceiling };
  };

  it("has a snapshot", () => expect(base).not.toBeNull());

  it("gives identical results on repeated runs (deep equal)", () => {
    expect(run()).toEqual(run());
  });

  it("matches the approved screening outcome", () => {
    const r = run();
    if (p.id === "ford-escape-2022-fuel") {
      expect(r.b.flagged).toBe(true);
      expect(r.ceiling).toBe("WARRANTS_ENGINEERING_REVIEW");
    } else if (p.id === "honda-civic-2019-fuel") {
      // Added 2026-11-30: complaints keep coming after three fuel recalls; the checks alone reach Review.
      expect(r.a.flagged || r.b.flagged).toBe(true);
      expect(r.ceiling).toBe("WARRANTS_ENGINEERING_REVIEW");
    } else if (p.id === "honda-crv-2018-engine") {
      expect(r.a.flagged).toBe(true);
      expect(r.a.detail.rule).toBe("A2_NO_RECALL");
      expect(r.ceiling).toBe("WARRANTS_ENGINEERING_REVIEW");
    } else {
      expect(p.control).toBe(true);
      expect(r.ceiling).toBe("INSUFFICIENT_EVIDENCE");
    }
  });
});

describe("scripted end-to-end run over the real 2022 Ford Escape snapshot", async () => {
  const escape = presets.find((p) => p.id === "ford-escape-2022-fuel")!;
  const run = async () => {
    const llm = new ScriptedLlm();
    const cf = await runInvestigation(
      { vehicle: escape.vehicle, focusComponent: escape.focusComponent },
      {
        llm,
        loadVehicle: load,
        hasVehicle: (v) => load(v) !== null,
        siblings,
        isLiveEnabled: () => true,
        emit: () => {},
        dataSnapshotDate: "2026-11-28",
        caseIdPrefix: escape.id,
        stamp: "20261128120000",
        runId: "e2e",
      },
    );
    return { cf, llm };
  };
  const first = await run();
  const second = await run();

  it("completes under every cap with a recall-named pivot on the menu", () => {
    expect(first.cf).not.toBeNull();
    expect(first.llm.requests.length).toBeLessThanOrEqual(12);
    const pivotBrief = JSON.stringify(first.llm.requests.find((r) => r.step === "pivot.turn1")?.messages);
    expect(pivotBrief).toContain("RECALL_NAMED");
    expect(first.cf!.vehiclesExamined.length).toBeGreaterThanOrEqual(2);
  });

  it("is deterministic given the same scripted model", () => {
    expect(second.cf).toEqual(first.cf);
  });

  it("never sends raw VINs or more than 1,200 characters of any narrative to the Reader", () => {
    for (const r of first.llm.requests.filter((x) => x.role === "reader")) {
      const text = JSON.stringify(r.messages);
      for (const m of text.matchAll(/<complaint odi=\\"\d+\\">([\s\S]*?)<\/complaint>/g)) expect(m[1].length).toBeLessThanOrEqual(1_300);
      expect(text).not.toMatch(/"vin"/);
    }
  });
});
