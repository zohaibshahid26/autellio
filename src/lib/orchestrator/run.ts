/**
 * The bounded multi-agent investigation (ARCHITECTURE §3, AGENTS §2).
 *
 * States S1–S15. Code computes every number and the verdict; agents choose
 * between options and write gated prose. Every LLM call goes through `guarded`,
 * which enforces the kill switch and the call/token caps before sending.
 * When a cap blocks a step, steps are shed in this order: Reader batches →
 * recheck → revise → pivot. PLAN, BRIEF, and REVIEW are never shed; if they
 * can't run, the verdict is INSUFFICIENT_EVIDENCE (CAP_REACHED).
 */
import {
  AGENT_SETTINGS,
  LLM_MAX_PARALLEL,
  MAX_PIVOT_TURNS,
  MAX_REVIEW_TURNS,
  MODELS,
  READER_BATCH_SIZE,
  ROUND1_NARRATIVES,
  caseFileDisclaimers,
} from "../config";
import { forcedSubmit, toolLoop, type GuardedCall, type GuardedResult } from "../agents/calls";
import { briefBrief, pivotBrief, planBrief, readerBrief, recheckBrief, reviewBrief, reviseBrief } from "../agents/briefs";
import type { AgentRole, ChatMessage, LlmPort, LlmRequest, ToolCall } from "../agents/port";
import { LlmError } from "../agents/port";
import { INVESTIGATOR_PROMPT, READER_PROMPT, SKEPTIC_PROMPT, SKEPTIC_RECHECK_SUFFIX } from "../agents/prompts";
import { TOOL_SPECS, toolError, toolResultText } from "../agents/tools";
import { complaintsInGroup, groupOverview } from "../defectMath/incidents";
import { buildPivotMenu, type MenuOption, type SiblingPair } from "../defectMath/menu";
import { checkPostRemedy } from "../defectMath/postRemedy";
import { batches, selectSample } from "../defectMath/sampling";
import { checkScope } from "../defectMath/scope";
import { checkSignalShape } from "../defectMath/signalShape";
import type { VehicleData } from "../defectMath/types";
import { computeVerdict, VERDICT_RANK } from "../defectMath/verdict";
import type {
  Actor,
  AutellioEvent,
  CaseFile,
  CheckResult,
  Claim,
  GateId,
  Objection,
  SamplingStrategy,
  StateId,
  StepStatus,
  Verdict,
} from "../events/types";
import { gateNumbers, gatePii, gateQuote, gateRefs, gateWording } from "../gates";
import {
  GetLedgerArgs,
  InspectVehicleArgs,
  ReadComplaintsArgs,
  RecheckArgs,
  SubmitPivots,
  SubmitPlan,
  SubmitRecheck,
  SubmitReviewEnvelope,
  SubmitBriefEnvelope,
  SubmitTagsEnvelope,
  ClaimItem,
  ObjectionItem,
  TagItem,
  salvage,
  validateArgs,
} from "../gates/schemas";
import type { ComponentGroup } from "../ingest/components";
import { TEXT_LIMITS, truncate } from "../ingest/redact";
import type { CleanComplaint } from "../ingest/types";
import { Ledger, sameVehicle } from "../ledger/ledger";
import { ledgerizeCheck, ledgerizeIncidents, ledgerizeOverview, ledgerizeQuote } from "../ledger/ledgerize";
import { vehicleKey, type VehicleRef } from "../nhtsa/types";
import { Budget, mandatoryReserve } from "./budget";
import { buyerSummary } from "./caseFile";
import type { CapLimits } from "../events/types";

export interface RunInput {
  vehicle: VehicleRef;
  focusComponent?: ComponentGroup | null;
}

export interface RunDeps {
  llm: LlmPort;
  loadVehicle: (v: VehicleRef) => VehicleData | null;
  hasVehicle: (v: VehicleRef) => boolean;
  siblings: readonly SiblingPair[];
  /** Kill switch, read before every LLM call. */
  isLiveEnabled: () => boolean;
  emit: (e: AutellioEvent) => void;
  dataSnapshotDate: string;
  /** "{presetId}" or "custom"; caseId = `${caseIdPrefix}-${stamp}`. */
  caseIdPrefix: string;
  stamp: string; // yyyyMMddHHmmss, supplied by the caller (keeps this module clock-free)
  runId: string;
  clock?: () => number; // ms; for event `t`
  signal?: AbortSignal;
  caps?: Partial<CapLimits>;
  replayUrl?: string;
}

class AbortedError extends Error {}

/** Label for check entries computed in round 1 (before any pivot vehicle is examined). */
export const ROUND1_NOTE = "round 1, base vehicle only";

const SUBMIT_PLAN = TOOL_SPECS.submit_plan;

export async function runInvestigation(input: RunInput, deps: RunDeps): Promise<CaseFile | null> {
  const clock = deps.clock ?? (() => 0);
  const t0 = clock();
  let seq = 0;
  const emit = <T extends AutellioEvent["type"]>(type: T, actor: Actor, payload: Extract<AutellioEvent, { type: T }>["payload"]) =>
    deps.emit({ seq: ++seq, t: Math.max(0, clock() - t0), actor, type, payload } as AutellioEvent);
  const step = (state: StateId, status: StepStatus, reason?: string) =>
    emit("step", "code", reason ? { state, status, reason } : { state, status });
  const checkAbort = () => {
    if (deps.signal?.aborted) throw new AbortedError();
  };

  const budget = new Budget(deps.caps);
  const ledger = new Ledger();
  let killed = false;
  /** Which cap blocked the most recent call, so skipped steps say which limit stopped them. */
  let lastBlockedCap: string | null = null;
  const capSkipReason = () => (lastBlockedCap === "RUN_TOKENS" ? "Skipped: token limit reached" : "Skipped: call limit reached");
  const reasonsExtra: string[] = [];

  // ---- guarded LLM call: kill switch + caps + usage accounting -------------
  const guarded: GuardedCall = async (req) => {
    checkAbort();
    if (killed || !deps.isLiveEnabled()) {
      killed = true;
      return { status: "blocked", reason: "killed" };
    }
    const promptChars = req.messages.reduce((n, m) => n + (("content" in m && m.content) || "").length, 0) +
      JSON.stringify(req.tools).length;
    // Optional pre-brief steps must leave the token reserve for BRIEF + REVIEW (priority shedding by tokens).
    const optionalPreBrief = /^(reader|pivot)/.test(req.step);
    const pre = budget.preflight(promptChars, req.maxTokens, optionalPreBrief ? mandatoryReserve(budget.caps.MAX_RUN_TOKENS) : 0);
    if (!pre.ok) {
      lastBlockedCap = pre.cap;
      emitBudget();
      return { status: "blocked", reason: "cap" };
    }
    budget.startCall();
    const held = budget.hold(promptChars, req.maxTokens);
    try {
      const response = await deps.llm.complete({ ...req, signal: deps.signal } as LlmRequest);
      budget.recordUsage(req.model, response.usage, response.costUsd);
      budget.calibrate(promptChars, response.usage.inputTokens);
      emitBudget();
      return { status: "ok", response } satisfies GuardedResult;
    } catch (e) {
      emitBudget();
      if (deps.signal?.aborted) throw new AbortedError();
      const message = e instanceof LlmError ? `${e.code}: upstream model error` : "upstream model error";
      return { status: "error", message };
    } finally {
      budget.release(held);
    }
  };
  const emitBudget = () =>
    emit("budget.update", "code", {
      calls: budget.calls,
      tokensIn: budget.tokensIn,
      tokensOut: budget.tokensOut,
      costEstimateUsd: budget.cost(),
      capsHit: [...budget.capsHit],
    });
  const base = (role: AgentRole) => ({
    role,
    model: MODELS[role],
    temperature: AGENT_SETTINGS[role].temperature,
    maxTokens: AGENT_SETTINGS[role].maxTokens,
  });
  const sys = (role: AgentRole, extra?: string): ChatMessage => ({
    role: "system",
    content: (role === "investigator" ? INVESTIGATOR_PROMPT : role === "reader" ? READER_PROMPT : SKEPTIC_PROMPT) + (extra ? `\n${extra}` : ""),
  });
  const schemaFail = (subject: string) => (reason: string) =>
    emit("gate.result", "code", { gate: "G6_SCHEMA", subject, pass: false, reason });

  // ---- call reservation (priority shedding) ---------------------------------
  // An optional step may only use calls left over after reserving the minimum
  // cost of every step that outranks it. Priority, kept longest first:
  //   BRIEF, REVIEW (mandatory) > PIVOT > REVISE > RECHECK > READER batches.
  const MIN_COST = { brief: 1, review: 1, pivot: 1, revise: 1, recheck: 1 } as const;
  const remainingCalls = () => budget.caps.MAX_LLM_CALLS - budget.calls;
  const reserveFor = (stepName: "reader" | "pivot" | "plan" | "brief") => {
    switch (stepName) {
      case "reader":
        return MIN_COST.brief + MIN_COST.review + (pivotPending ? MIN_COST.pivot : 0) + MIN_COST.revise + MIN_COST.recheck;
      case "pivot":
      case "plan":
        return MIN_COST.brief + MIN_COST.review;
      case "brief":
        return MIN_COST.review;
    }
  };
  let pivotPending = true;
  /** Repair turns are allowed only if they don't eat into reserved calls. */
  const repairsAllowed = (reserve: number) => (remainingCalls() - 1 - reserve >= 1 ? 1 : 0);

  emit("run.started", "code", {
    runId: deps.runId,
    mode: "live",
    vehicle: input.vehicle,
    focusComponent: input.focusComponent ?? null,
    caps: budget.caps,
    dataSnapshotDate: deps.dataSnapshotDate,
  });

  try {
    // ---- S1 GATE_LIVE ------------------------------------------------------
    step("S1", "running");
    if (!deps.isLiveEnabled()) {
      step("S1", "failed", "Live runs are switched off");
      emit("run.error", "code", { code: "LIVE_DISABLED", message: "Live runs are switched off. Replays still work.", recoverable: true, replayUrl: deps.replayUrl });
      return null;
    }
    step("S1", "done");

    // ---- S2 LOAD_BASE ------------------------------------------------------
    checkAbort();
    step("S2", "running");
    const baseData = deps.loadVehicle(input.vehicle);
    if (!baseData) {
      step("S2", "failed", "NHTSA data for this vehicle isn't available");
      emit("run.error", "code", { code: "DATA_UNAVAILABLE", message: "NHTSA data for this vehicle isn't available right now. Recorded cases still work.", recoverable: true, replayUrl: deps.replayUrl });
      return null;
    }
    const loaded = new Map<string, VehicleData>([[vehicleKey(baseData.vehicle), baseData]]);
    step("S2", "done");

    // ---- S3 OVERVIEW -------------------------------------------------------
    step("S3", "running");
    const overview = ledgerizeOverview(baseData, ledger);
    step("S3", "done");

    const examinedYears = () => [...loaded.values()].map((d) => d.vehicle.modelYear);
    const stopWords = () => [...loaded.values()].flatMap((d) => [d.vehicle.make, d.vehicle.model]);
    const results = new Map<string, CheckResult>(); // by check id
    const verifiedRecurrence = new Map<string, Set<string>>(); // vehicleKey → ODIs

    // ---- S4 PLAN (never shed) ---------------------------------------------
    step("S4", "running");
    const fallbackFocus: ComponentGroup =
      input.focusComponent ?? groupOverview(baseData).find((r) => r.group !== "OTHER")?.group ?? "OTHER";
    const planOut = await forcedSubmit(
      guarded, base("investigator"), "plan",
      [sys("investigator"), { role: "user", content: planBrief(baseData.vehicle, overview, input.focusComponent ?? null) }],
      SUBMIT_PLAN, SubmitPlan, schemaFail("plan"), repairsAllowed(reserveFor("plan")),
    );
    if (!planOut.ok && planOut.blocked && planOut.blocked !== "error") {
      step("S4", "failed", planOut.blocked === "killed" ? "Live runs were switched off" : (lastBlockedCap === "RUN_TOKENS" ? "Token limit reached before planning" : "Call limit reached before planning"));
      return finish({ baseData, focus: fallbackFocus, results, noChecks: true, cap: planOut.blocked === "cap", claims: [], dropped: [], objections: [], reviewed: false, revised: false });
    }
    const usedFallbackPlan = !planOut.ok;
    const focus: ComponentGroup = input.focusComponent ?? (planOut.ok ? planOut.data.focusComponent : fallbackFocus);
    const hypotheses = planOut.ok ? planOut.data.hypotheses.map((h, i) => ({ id: `H${i + 1}`, ...h })) : [];
    const preliminaryB = checkPostRemedy(baseData, focus, null);
    const strategy: SamplingStrategy = planOut.ok
      ? planOut.data.samplingStrategy
      : preliminaryB.numbers.recallsInGroup > 0 ? "post_remedy" : "recent";
    ledgerizeIncidents(baseData, focus, ledger);
    emit("plan", "investigator", { focusComponent: focus, hypotheses, samplingStrategy: strategy, fallback: usedFallbackPlan });
    step("S4", "done", usedFallbackPlan ? "Model plan unavailable; used the code default plan" : undefined);

    // ---- S5 READ (shed first) ---------------------------------------------
    const remedyDateFor = (d: VehicleData) => {
      const b = checkPostRemedy(d, focus, null);
      return typeof b.detail.topRemedyAvailableDate === "string" ? b.detail.topRemedyAvailableDate : null;
    };
    const coded = new Set<string>();
    const readComplaints = async (data: VehicleData, n: number, label: string): Promise<void> => {
      const sample = selectSample(data, focus, strategy, n, remedyDateFor(data), coded);
      if (sample.length === 0) return;
      const allBatches = batches(sample, READER_BATCH_SIZE);
      const allowed = Math.max(0, remainingCalls() - reserveFor("reader"));
      if (allowed < allBatches.length) budget.capsHit.add("LLM_CALLS");
      const groups = allBatches.slice(0, allowed);
      for (let i = 0; i < groups.length; i += LLM_MAX_PARALLEL) {
        const wave = groups.slice(i, i + LLM_MAX_PARALLEL);
        const outs = await Promise.all(
          wave.map((batch, j) =>
            forcedSubmit(
              guarded, base("reader"), `${label}.batch${i + j + 1}`,
              [sys("reader"), { role: "user", content: readerBrief(batch) }],
              TOOL_SPECS.submit_tags, SubmitTagsEnvelope, schemaFail(`${label} batch ${i + j + 1}`), 0,
            ).then((o) => ({ o, batch })),
          ),
        );
        for (const { o, batch } of outs) {
          if (!o.ok) continue; // shed or failed batch: its narratives aren't counted
          budget.narratives += batch.length;
          batch.forEach((c) => coded.add(c.odi));
          const byOdi = new Map(batch.map((c: CleanComplaint) => [c.odi, c.narrative]));
          const tags = salvage(TagItem, o.data.tags);
          for (const r of tags.rejected) emit("gate.result", "code", { gate: "G6_SCHEMA", subject: `${label} tag ${r.index + 1}`, pass: false, reason: r.reason });
          for (const { item: tag } of tags.kept) {
            const g = gateQuote(tag, byOdi);
            emit("gate.result", "code", { gate: "G3_QUOTE", subject: `ODI ${tag.odi}`, pass: g.pass, reason: g.reason });
            if (!g.pass) continue;
            if (tag.repairMentioned && tag.recurrenceAfterRepair) {
              const key = vehicleKey(data.vehicle);
              if (!verifiedRecurrence.has(key)) verifiedRecurrence.set(key, new Set());
              verifiedRecurrence.get(key)!.add(tag.odi);
              ledgerizeQuote(tag.odi, tag.quote, data.vehicle, ledger);
            }
          }
        }
      }
    };
    step("S5", "running");
    const r1Budget = Math.min(ROUND1_NARRATIVES, budget.remainingNarratives());
    await readComplaints(baseData, r1Budget, "reader.r1");
    step("S5", budget.narratives > 0 ? "done" : "skipped", budget.narratives > 0 ? undefined : killed ? "Live runs were switched off" : "No complaints read (limit reached or none to read)");

    // ---- S6 CHECKS_R1 -----------------------------------------------------
    const computeChecks = (d: VehicleData, others: VehicleData[], note?: string) => {
      const verified = verifiedRecurrence.get(vehicleKey(d.vehicle));
      const isRead = budget.narratives > 0;
      return [
        checkScope(d, others, focus),
        checkPostRemedy(d, focus, isRead ? [...(verified ?? [])] : null),
        checkSignalShape(d, focus),
      ].map((o) => ledgerizeCheck(o, ledger, note));
    };
    step("S6", "running");
    for (const r of computeChecks(baseData, [], ROUND1_NOTE)) results.set(r.id, r);
    budget.rounds = 1;
    const menu: MenuOption[] = buildPivotMenu(baseData, focus, deps.hasVehicle, deps.siblings);
    step("S6", "done");

    // ---- S7 PIVOT (shed 4th) ----------------------------------------------
    const inspected = new Map<string, CheckResult[]>(); // optionId → checks
    const executeInspect = (tc: ToolCall): string => {
      const callId = tc.id;
      const v = validateArgs(InspectVehicleArgs, tc.arguments);
      emit("tool.call", "investigator", { callId, tool: "nhtsa_inspect_vehicle", args: v.ok ? v.data : { invalid: true } });
      const done = (result: unknown, ok: boolean, refs: string[] = []) => {
        const { text, truncated } = toolResultText(result);
        emit("tool.result", "code", { callId, tool: "nhtsa_inspect_vehicle", ok, summary: text, ledgerRefs: refs, truncated });
        return text;
      };
      if (!v.ok) return done(toolError("INVALID_ARGUMENTS", v.reason), false);
      const option = menu.find((m) => m.optionId === v.data.optionId);
      if (!option) return done(toolError("UNKNOWN_OPTION", "Use an option id from the menu."), false);
      const cached = inspected.get(option.optionId);
      if (!cached && budget.remainingBranches() === 0) {
        budget.capsHit.add("BRANCHES");
        return done(toolError("BRANCH_CAP", "No inspection slots left; call submit_pivots."), false);
      }
      let checks = cached;
      if (!checks) {
        const data = deps.loadVehicle(option.vehicle);
        if (!data) return done(toolError("DATA_UNAVAILABLE", "No data for this option."), false);
        loaded.set(vehicleKey(data.vehicle), data);
        budget.branches++;
        checks = computeChecks(data, [baseData]);
        inspected.set(option.optionId, checks);
      }
      const d = loaded.get(vehicleKey(option.vehicle))!;
      const refs = checks.flatMap((c) => c.ledgerRefs);
      return done(
        {
          vehicle: option.vehicle,
          why: option.why,
          groupComplaints: complaintsInGroup(d.complaints, focus).length,
          checks: checks.map((c) => ({ checkId: c.id, check: c.check, flagged: c.flagged, label: c.label, numbers: c.numbers, ledgerRefs: c.ledgerRefs })),
        },
        true,
        refs,
      );
    };

    let chosen: { optionId: string; rationale: string }[] = [];
    step("S7", "running");
    const pivotTurns = Math.min(MAX_PIVOT_TURNS, remainingCalls() - reserveFor("pivot"));
    if (menu.length === 0) {
      pivotPending = false;
      step("S7", "skipped", "No pivot options for this vehicle");
    } else if (pivotTurns < 1) {
      pivotPending = false;
      budget.capsHit.add("LLM_CALLS");
      step("S7", "skipped", "Skipped: call limit reached");
    } else {
      const pivotOut = await toolLoop(
        guarded, base("investigator"), "pivot",
        [sys("investigator"), { role: "user", content: pivotBrief([...results.values()], menu, hypotheses) }],
        [TOOL_SPECS.nhtsa_inspect_vehicle], TOOL_SPECS.submit_pivots, SubmitPivots,
        executeInspect, pivotTurns, schemaFail("pivot"),
      );
      pivotPending = false;
      if (pivotOut.ok) {
        const seen = new Set<string>();
        chosen = pivotOut.data.chosen.filter((c) => menu.some((m) => m.optionId === c.optionId) && !seen.has(c.optionId) && seen.add(c.optionId));
      } else {
        // Fallback: keep whatever was already inspected (code decides, no new choices).
        chosen = [...inspected.keys()].map((optionId) => ({ optionId, rationale: "Inspected before the pivot step ended." }));
      }
      chosen = chosen.slice(0, budget.caps.MAX_BRANCHES);
      emit("pivot.decision", "investigator", {
        menu: menu.map((m) => ({ optionId: m.optionId, type: m.type, vehicle: m.vehicle, why: m.why })),
        chosen,
        declined: menu.filter((m) => !chosen.some((c) => c.optionId === m.optionId)).map((m) => m.optionId),
        stop: pivotOut.ok ? pivotOut.data.stop : true,
      });
      step("S7", pivotOut.ok ? "done" : chosen.length ? "done" : "skipped",
        pivotOut.ok ? undefined : pivotOut.blocked === "cap" ? capSkipReason() : pivotOut.blocked === "killed" ? "Live runs were switched off" : "Pivot step ended without a valid choice");
    }

    // ---- S8 CHECKS_R2 -----------------------------------------------------
    step("S8", "running");
    const pivotData: VehicleData[] = [];
    for (const c of chosen) {
      const option = menu.find((m) => m.optionId === c.optionId)!;
      const data = loaded.get(vehicleKey(option.vehicle)) ?? deps.loadVehicle(option.vehicle);
      if (!data) continue;
      loaded.set(vehicleKey(data.vehicle), data);
      if (!inspected.has(c.optionId)) budget.branches = Math.min(budget.caps.MAX_BRANCHES, budget.branches + 1);
      pivotData.push(data);
    }
    if (pivotData.length > 0 && budget.rounds < budget.caps.MAX_ROUNDS) {
      budget.rounds = 2;
      // One Reader batch over the pivot with the most focus-group complaints.
      const remaining = budget.remainingNarratives();
      if (remaining >= 5) {
        const target = [...pivotData].sort((a, b) => complaintsInGroup(b.complaints, focus).length - complaintsInGroup(a.complaints, focus).length)[0];
        await readComplaints(target, Math.min(READER_BATCH_SIZE, remaining), "reader.r2");
      }
      for (const d of pivotData) {
        const fresh = computeChecks(d, [baseData]).filter((r) => r.check !== "A");
        for (const r of fresh) results.set(r.id, r);
      }
      // Final recall-coverage check across the base and every chosen pivot.
      const finalA = ledgerizeCheck(checkScope(baseData, pivotData, focus), ledger);
      results.set(finalA.id, finalA);
      step("S8", "done");
    } else {
      step("S8", "skipped", "No pivots chosen");
    }
    if (budget.narratives === 0 && killed) reasonsExtra.push("Live runs were switched off during the run");

    const allChecks = () => [...results.values()];
    const citedEntries = (refs: string[]) => refs.map((id) => ledger.get(id)).filter((e) => !!e);

    // ---- S9 BRIEF (never shed) + S10 GATE_BRIEF -----------------------------
    const gateClaims = (rawItems: unknown[], prefix: string): { kept: Claim[]; dropped: { text: string; gate: GateId; reason: string }[] } => {
      const kept: Claim[] = [];
      const dropped: { text: string; gate: GateId; reason: string }[] = [];
      const items = salvage(ClaimItem, rawItems);
      for (const r of items.rejected) {
        const id = `${prefix}${r.index + 1}`;
        emit("gate.result", "code", { gate: "G6_SCHEMA", subject: `claim ${id}`, pass: false, reason: r.reason });
        const text = typeof (r.raw as { text?: unknown })?.text === "string" ? String((r.raw as { text: string }).text).slice(0, 280) : "(invalid claim)";
        dropped.push({ text, gate: "G6_SCHEMA", reason: r.reason });
      }
      items.kept.forEach(({ item: c, index: i }) => {
        const id = `${prefix}${i + 1}`;
        const claim: Claim = { id, text: c.text, ledgerRefs: c.ledgerRefs, ...(c.check ? { check: c.check } : {}) };
        const checksRun: [GateId, ReturnType<typeof gateRefs>][] = [
          ["G1_REFS", gateRefs(claim, ledger)],
          ["G2_NUMBERS", gateNumbers(c.text, citedEntries(c.ledgerRefs), examinedYears())],
          ["G4_WORDING", gateWording(c.text, "claim")],
          ["G5_PII", gatePii(c.text, ledger.citedOdis(), stopWords())],
        ];
        let failed: [GateId, string] | null = null;
        for (const [gate, out] of checksRun) {
          emit("gate.result", "code", { gate, subject: `claim ${id}`, pass: out.pass, reason: out.reason });
          if (!out.pass && !failed) failed = [gate, out.reason ?? "failed"];
        }
        if (failed) dropped.push({ text: c.text, gate: failed[0], reason: failed[1] });
        else kept.push(claim);
      });
      return { kept, dropped };
    };

    step("S9", "running");
    const briefOut = await forcedSubmit(
      guarded, base("investigator"), "brief",
      [sys("investigator"), { role: "user", content: briefBrief(allChecks(), ledger.index({ group: focus })) }],
      TOOL_SPECS.submit_brief, SubmitBriefEnvelope, schemaFail("brief"), repairsAllowed(reserveFor("brief")),
    );
    if (!briefOut.ok && briefOut.blocked && briefOut.blocked !== "error") {
      step("S9", "failed", briefOut.blocked === "killed" ? "Live runs were switched off" : (lastBlockedCap === "RUN_TOKENS" ? "Token limit reached before the brief" : "Call limit reached before the brief"));
      return finish({ baseData, focus, results, noChecks: false, cap: briefOut.blocked === "cap", claims: [], dropped: [], objections: [], reviewed: false, revised: false, forceInsufficient: true });
    }
    step("S9", briefOut.ok ? "done" : "failed", briefOut.ok ? undefined : "The brief failed validation");
    step("S10", "running");
    let { kept: claims, dropped } = briefOut.ok ? gateClaims(briefOut.data.claims, "C") : { kept: [] as Claim[], dropped: [] as { text: string; gate: GateId; reason: string }[] };
    step("S10", "done");

    // ---- S11 REVIEW (never shed) ------------------------------------------
    const executeSkepticTool = (tc: ToolCall): string => {
      const callId = tc.id;
      const finish = (tool: "nhtsa_read_complaints" | "case_recheck" | "case_get_ledger", result: unknown, ok: boolean, refs: string[] = []) => {
        const { text, truncated } = toolResultText(result);
        emit("tool.result", "code", { callId, tool, ok, summary: text, ledgerRefs: refs, truncated });
        return text;
      };
      if (tc.name === "case_recheck") {
        const v = validateArgs(RecheckArgs, tc.arguments);
        emit("tool.call", "skeptic", { callId, tool: "case_recheck", args: v.ok ? v.data : { invalid: true } });
        if (!v.ok) return finish("case_recheck", toolError("INVALID_ARGUMENTS", v.reason), false);
        const existing = results.get(v.data.checkId);
        if (!existing) return finish("case_recheck", toolError("UNKNOWN_CHECK", "Use a checkId from the check results."), false);
        const d = loaded.get(vehicleKey(existing.vehicle))!;
        const others = existing.check === "A" && sameVehicle(existing.vehicle, baseData.vehicle) ? pivotData : existing.check === "A" ? [baseData] : [];
        const verified = verifiedRecurrence.get(vehicleKey(d.vehicle));
        const again =
          existing.check === "A" ? checkScope(d, others, focus)
          : existing.check === "B" ? checkPostRemedy(d, focus, budget.narratives > 0 ? [...(verified ?? [])] : null)
          : checkSignalShape(d, focus);
        const matches = again.flagged === existing.flagged && JSON.stringify(again.numbers) === JSON.stringify(existing.numbers);
        return finish("case_recheck", { checkId: existing.id, flagged: again.flagged, label: again.label, numbers: again.numbers, thresholds: again.thresholds, matchesReported: matches }, true, existing.ledgerRefs);
      }
      if (tc.name === "nhtsa_read_complaints") {
        const v = validateArgs(ReadComplaintsArgs, tc.arguments);
        emit("tool.call", "skeptic", { callId, tool: "nhtsa_read_complaints", args: v.ok ? v.data : { invalid: true } });
        if (!v.ok) return finish("nhtsa_read_complaints", toolError("INVALID_ARGUMENTS", v.reason), false);
        const cited = ledger.citedOdis();
        const notCited = v.data.odiNumbers.filter((o) => !cited.has(o));
        if (notCited.length) return finish("nhtsa_read_complaints", toolError("NOT_IN_LEDGER", "Only ODI numbers already cited can be read."), false);
        const all = [...loaded.values()].flatMap((d) => d.complaints);
        const excerpts = v.data.odiNumbers.map((o) => {
          const c = all.find((x) => x.odi === o);
          return c ? { odi: o, filedDate: c.filedDate, groups: c.groups, excerpt: truncate(c.narrative, TEXT_LIMITS.DISPLAY) } : { odi: o, excerpt: null };
        });
        return finish("nhtsa_read_complaints", { excerpts }, true);
      }
      if (tc.name === "case_get_ledger") {
        const v = validateArgs(GetLedgerArgs, tc.arguments);
        emit("tool.call", "skeptic", { callId, tool: "case_get_ledger", args: v.ok ? v.data : { invalid: true } });
        if (!v.ok) return finish("case_get_ledger", toolError("INVALID_ARGUMENTS", v.reason), false);
        return finish("case_get_ledger", { entries: v.data.ids.map((id) => ledger.get(id) ?? { id, missing: true }) }, true, v.data.ids);
      }
      return JSON.stringify(toolError("UNKNOWN_TOOL", "This tool is not available."));
    };

    const gateObjection = (o: { severity: "low" | "medium" | "high"; kind: string; text: string; targets: string[] }, id: string) => {
      const outs: [GateId, ReturnType<typeof gateWording>][] = [
        ["G2_NUMBERS", gateNumbers(o.text, ledger.all(), examinedYears())],
        ["G4_WORDING", gateWording(o.text, "objection")],
        ["G5_PII", gatePii(o.text, ledger.citedOdis(), stopWords())],
      ];
      let ok = true;
      for (const [gate, out] of outs) {
        if (!out.pass) {
          emit("gate.result", "code", { gate, subject: `objection ${id}`, pass: false, reason: out.reason });
          ok = false;
        }
      }
      return ok;
    };

    step("S11", "running");
    let objections: Objection[] = [];
    let reviewed = false;
    const reviewTurns = Math.min(MAX_REVIEW_TURNS, remainingCalls());
    if (reviewTurns < 1) {
      budget.capsHit.add("LLM_CALLS");
      step("S11", "failed", "Call limit reached before review");
      return finish({ baseData, focus, results, noChecks: false, cap: true, claims, dropped, objections: [], reviewed: false, revised: false, forceInsufficient: true });
    }
    const reviewOut = await toolLoop(
      guarded, base("skeptic"), "review",
      [sys("skeptic"), { role: "user", content: reviewBrief(baseData.vehicle, focus, allChecks(), ledger.index({ group: focus }), claims) }],
      [TOOL_SPECS.case_recheck, TOOL_SPECS.nhtsa_read_complaints, TOOL_SPECS.case_get_ledger], TOOL_SPECS.submit_review, SubmitReviewEnvelope,
      executeSkepticTool, reviewTurns, schemaFail("review"),
    );
    if (!reviewOut.ok && reviewOut.blocked && reviewOut.blocked !== "error") {
      step("S11", "failed", reviewOut.blocked === "killed" ? "Live runs were switched off" : lastBlockedCap === "RUN_TOKENS" ? "Token limit reached before review" : "Call limit reached before review");
      return finish({ baseData, focus, results, noChecks: false, cap: reviewOut.blocked === "cap", claims, dropped, objections: [], reviewed: false, revised: false, forceInsufficient: true });
    }
    if (reviewOut.ok) {
      reviewed = true;
      let n = 0;
      const items = salvage(ObjectionItem, reviewOut.data.objections);
      for (const r of items.rejected) emit("gate.result", "code", { gate: "G6_SCHEMA", subject: `objection ${r.index + 1}`, pass: false, reason: r.reason });
      for (const { item: o } of items.kept) {
        const id = `O${++n}`;
        if (!gateObjection(o, id)) continue;
        const obj: Objection = { id, severity: o.severity, kind: o.kind, text: o.text, targets: o.targets, resolved: false };
        objections.push(obj);
        emit("skeptic.objection", "skeptic", { objectionId: id, severity: o.severity, kind: o.kind, text: o.text, targets: o.targets });
      }
      step("S11", "done");
    } else {
      step("S11", "failed", "Skeptic review unavailable; verdict capped at Watch");
      reasonsExtra.push("Skeptic review unavailable");
    }

    // ---- S12 REVISE (shed 3rd) + S13 RECHECK (shed 2nd) ---------------------
    let revised = false;
    const needsRevision = objections.some((o) => o.severity !== "low");
    step("S12", "running");
    if (needsRevision && remainingCalls() < 1) {
      budget.capsHit.add("LLM_CALLS");
      step("S12", "skipped", "Skipped: call limit reached");
    } else if (needsRevision && budget.revisions < budget.caps.MAX_REVISIONS && claims.length > 0) {
      const reviseOut = await forcedSubmit(
        guarded, base("investigator"), "revise",
        [sys("investigator"), { role: "user", content: reviseBrief(claims, objections, ledger.index({ group: focus })) }],
        TOOL_SPECS.submit_brief, SubmitBriefEnvelope, schemaFail("revise"), repairsAllowed(0),
      );
      if (reviseOut.ok) {
        budget.revisions = 1;
        revised = true;
        const before = claims.length;
        const g = gateClaims(reviseOut.data.claims, "R");
        claims = g.kept;
        dropped = [...dropped, ...g.dropped];
        emit("revision", "investigator", { revision: 1, addressed: reviseOut.data.addressedObjections ?? [], claimsBefore: before, claimsAfter: claims.length });
        step("S12", "done");
      } else {
        step("S12", "skipped", reviseOut.blocked === "cap" ? capSkipReason() : reviseOut.blocked === "killed" ? "Live runs were switched off" : "Revision failed validation");
      }
    } else {
      step("S12", "skipped", needsRevision ? "Nothing to revise" : "No medium or high objections");
    }

    step("S13", "running");
    if (revised && objections.length > 0 && remainingCalls() < 1) {
      budget.capsHit.add("LLM_CALLS");
      step("S13", "skipped", "Skipped: call limit reached");
    } else if (revised && objections.length > 0) {
      const recheckOut = await forcedSubmit(
        guarded, base("skeptic"), "recheck",
        [sys("skeptic", SKEPTIC_RECHECK_SUFFIX), { role: "user", content: recheckBrief(objections, claims, ledger.index({ group: focus })) }],
        TOOL_SPECS.submit_recheck, SubmitRecheck, schemaFail("recheck"), 0,
      );
      if (recheckOut.ok) {
        const map = new Map(recheckOut.data.results.map((r) => [r.objectionId, r.resolved]));
        objections = objections.map((o) => ({ ...o, resolved: map.get(o.id) === true }));
        step("S13", "done");
      } else {
        step("S13", "skipped", recheckOut.blocked === "cap" ? capSkipReason() : "Recheck unavailable; objections stay unresolved");
      }
    } else {
      step("S13", "skipped", revised ? "No objections" : "No revision to recheck");
    }

    return finish({ baseData, focus, results, noChecks: false, cap: false, claims, dropped, objections, reviewed, revised });
  } catch (e) {
    if (e instanceof AbortedError) {
      emit("run.error", "code", { code: "ABORTED", message: "Investigation stopped.", recoverable: true, replayUrl: deps.replayUrl });
      return null;
    }
    emit("run.error", "code", { code: "INTERNAL", message: "The investigation stopped unexpectedly. Play the recorded investigation instead.", recoverable: true, replayUrl: deps.replayUrl });
    return null;
  }

  // ---- S14 VERDICT + S15 DONE ----------------------------------------------
  function finish(s: {
    baseData: VehicleData;
    focus: ComponentGroup;
    results: Map<string, CheckResult>;
    noChecks: boolean;
    cap: boolean;
    claims: Claim[];
    dropped: { text: string; gate: GateId; reason: string }[];
    objections: Objection[];
    reviewed: boolean;
    revised: boolean;
    forceInsufficient?: boolean;
  }): CaseFile {
    step("S14", "running");
    const baseChecks = [...s.results.values()].filter((r) => sameVehicle(r.vehicle, s.baseData.vehicle));
    // Use the final (last-computed) A for the base vehicle.
    const latest = new Map<string, CheckResult>();
    for (const r of baseChecks) latest.set(r.check, r);
    const groupComplaints = complaintsInGroup(s.baseData.complaints, s.focus).length;
    const v = computeVerdict({
      checks: [...latest.values()].map((r) => ({ check: r.check, flagged: r.flagged })),
      groupComplaints,
      objections: s.objections,
      briefEmpty: !s.noChecks && s.claims.length === 0,
      noCompletedChecks: s.noChecks,
    });
    let level: Verdict = v.level;
    const reasons = [...v.reasons, ...reasonsExtra];
    if (!s.reviewed && !s.noChecks && VERDICT_RANK[level] > VERDICT_RANK.WATCH) {
      level = "WATCH";
      reasons.push("Not reviewed by the Skeptic");
    }
    if (killed) {
      level = "INSUFFICIENT_EVIDENCE";
      reasons.push("LIVE_DISABLED_MID_RUN");
    } else if (s.forceInsufficient || (s.cap && s.noChecks)) {
      level = "INSUFFICIENT_EVIDENCE";
      if (s.cap) reasons.push("CAP_REACHED");
    }
    emit("verdict", "code", { verdict: level, reasons, downgradedBy: v.downgradedBy });
    step("S14", "done");

    const caseFile: CaseFile = {
      schemaVersion: 1,
      caseId: `${deps.caseIdPrefix}-${deps.stamp}`,
      vehicle: s.baseData.vehicle,
      focusComponent: s.focus,
      mode: "live",
      dataSnapshotDate: deps.dataSnapshotDate,
      vehiclesExamined: [...new Map([...s.results.values()].map((r) => [vehicleKey(r.vehicle), r.vehicle])).values()],
      checks: [...s.results.values()],
      ledger: ledger.all(),
      brief: { claims: s.claims, droppedClaims: s.dropped, revised: s.revised },
      skeptic: { objections: s.objections, reviewed: s.reviewed },
      verdict: { level, ceiling: v.ceiling, reasons, downgradedBy: v.downgradedBy },
      buyerSummary: buyerSummary(level, s.baseData.vehicle, s.focus, [...latest.values()]),
      caps: budget.usage(),
      costEstimateUsd: budget.cost(),
      disclaimers: caseFileDisclaimers(deps.dataSnapshotDate),
    };
    step("S15", "done");
    emit("run.completed", "code", { caseFile });
    return caseFile;
  }
}
