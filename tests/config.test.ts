import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CAPS,
  COPY,
  MODELS,
  PRICE_TABLE_USD_PER_MTOK,
  THRESHOLDS,
  VERDICT_COPY,
  attributionCopy,
  caseFileDisclaimers,
  isCustomVehiclesEnabled,
  isLiveEnabled,
} from "@/lib/config";

describe("config: hard caps match CLAUDE.md and SPEC §7.6", () => {
  it("has the exact cap values", () => {
    expect(CAPS).toEqual({
      MAX_ROUNDS: 2,
      MAX_BRANCHES: 3,
      MAX_REVISIONS: 1,
      MAX_LLM_CALLS: 12,
      MAX_RUN_TOKENS: 80_000,
      MAX_NARRATIVES_CODED: 40,
    });
  });

  it("worst-case LLM call plan fits under MAX_LLM_CALLS (ARCHITECTURE §3)", () => {
    const worstCase = { plan: 1, reader: 3, pivot: 2, brief: 1, review: 2, revise: 1, recheck: 1 };
    const total = Object.values(worstCase).reduce((a, b) => a + b, 0);
    expect(total).toBe(11);
    expect(total).toBeLessThanOrEqual(CAPS.MAX_LLM_CALLS);
  });
});

describe("config: thresholds match SPEC §7.2 and §7.4", () => {
  it("has the exact starting thresholds", () => {
    expect(THRESHOLDS).toMatchObject({
      SCOPE_MIN_COMPLAINTS: 10,
      SCOPE_NO_RECALL_MIN: 50,
      REMEDY_LAG_DAYS: 60,
      POST_REMEDY_MIN: 10,
      SUSTAINED_MIN_COMPLAINTS: 15,
      RECURRENCE_QUOTES_MIN: 2,
      SPIKE_WINDOW_DAYS: 42,
      SPIKE_SHARE: 0.5,
      SUSTAINED_MIN_ACTIVE_MONTHS: 6,
      SUSTAINED_MIN_QUARTERS: 3,
      RECALL_ALIGNED_DAYS: 45,
      MIN_GROUP_COMPLAINTS: 15,
    });
  });
});

describe("config: models and prices", () => {
  it("uses the documented model split", () => {
    expect(MODELS).toEqual({
      investigator: "claude-sonnet-5-5",
      reader: "claude-haiku",
      skeptic: "claude-sonnet-5-5",
    });
  });

  it("leaves prices unset until measured in Phase 1 (no guessed prices)", () => {
    for (const price of Object.values(PRICE_TABLE_USD_PER_MTOK)) {
      expect(price.input).toBeNull();
      expect(price.output).toBeNull();
    }
  });
});

describe("config: flags fail closed", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("live mode is off when the variable is unset", () => {
    vi.stubEnv("AUTELLIO_LIVE_ENABLED", undefined);
    expect(isLiveEnabled()).toBe(false);
  });

  it.each(["false", "0", "yes", "", " TRUE1"])("live mode is off for %j", (value) => {
    vi.stubEnv("AUTELLIO_LIVE_ENABLED", value);
    expect(isLiveEnabled()).toBe(false);
  });

  it("live mode is on only for the literal 'true' (case-insensitive) and is read per call", () => {
    vi.stubEnv("AUTELLIO_LIVE_ENABLED", "true");
    expect(isLiveEnabled()).toBe(true);
    vi.stubEnv("AUTELLIO_LIVE_ENABLED", "TRUE");
    expect(isLiveEnabled()).toBe(true);
    vi.stubEnv("AUTELLIO_LIVE_ENABLED", "false");
    expect(isLiveEnabled()).toBe(false);
  });

  it("custom vehicles are off by default", () => {
    vi.stubEnv("AUTELLIO_CUSTOM_VEHICLES", undefined);
    expect(isCustomVehiclesEnabled()).toBe(false);
  });
});

describe("config: required copy is exact (DATA_AND_SAFETY §4)", () => {
  it("has the exact disclaimer strings", () => {
    expect(COPY.NO_RATES).toBe("Counts are not rates: no sales or fleet denominator is available.");
    expect(COPY.UNVERIFIED).toBe(
      "Complaints are unverified consumer reports submitted to NHTSA. They have not been confirmed as defects.",
    );
    expect(attributionCopy("2026-11-28")).toBe(
      "Source: NHTSA (National Highway Traffic Safety Administration), via api.nhtsa.gov. Data snapshot: 2026-11-28.",
    );
  });

  it("caps the verdict vocabulary at three labels, strongest is 'Warrants engineering review'", () => {
    expect(Object.values(VERDICT_COPY).map((v) => v.label)).toEqual([
      "Warrants engineering review",
      "Watch",
      "Insufficient evidence",
    ]);
  });

  it("puts every case-file disclaimer in place, including the no-rates caveat", () => {
    const disclaimers = caseFileDisclaimers("2026-11-28");
    expect(disclaimers).toContain(COPY.NO_RATES);
    expect(disclaimers).toContain(COPY.NOT_AFFILIATED);
    expect(disclaimers).toHaveLength(6);
  });
});
