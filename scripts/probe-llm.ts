// Minimal LiteLLM probe (PLAN.md check 3.0). About 3 tiny calls, max_tokens 400 each.
// Confirms: gateway reachable, exact model ids, forced and auto tool calls work
// with our strict JSON schemas on both models, and real token usage and cost.
// Uses only synthetic text. Never prints the key.
//   npm run probe

import { INVESTIGATOR_PROMPT, READER_PROMPT } from "../src/lib/agents/prompts";
import { TOOL_SPECS } from "../src/lib/agents/tools";
import { gateQuote } from "../src/lib/gates";
import { SubmitPivots, SubmitPlan, SubmitTags, InspectVehicleArgs, validateArgs } from "../src/lib/gates/schemas";
import { MODELS } from "../src/lib/config";
import { LiteLlmClient, RpmLimiter, type TelemetryLine } from "../src/lib/llm-core";
import type { LlmRequest } from "../src/lib/agents/port";



process.loadEnvFile(".env.local");
const baseURL = process.env.LITELLM_BASE_URL ?? "";
const apiKey = process.env.LITELLM_API_KEY ?? "";
const host = (() => {
  try {
    const u = new URL(baseURL);
    return `${u.host}${u.pathname}`;
  } catch {
    return "(invalid)";
  }
})();

async function gatewayGet(path: string): Promise<{ status: number; json: unknown }> {
  const root = baseURL.replace(/\/v1\/?$/, "");
  try {
    const res = await fetch(`${root}${path}`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* not JSON */
    }
    return { status: res.status, json };
  } catch (e) {
    return { status: 0, json: { error: (e as Error).name } };
  }
}

const telemetry: TelemetryLine[] = [];
const client = new LiteLlmClient({
  baseURL,
  apiKey,
  isLiveEnabled: () => true,
  enforceKillSwitch: false, // probe only: the owner asked for this probe; the app always enforces the switch
  limiter: new RpmLimiter(10, 5_000),
  log: (l) => telemetry.push(l),
});

const SYNTHETIC_COMPLAINT = {
  odi: "90000001",
  narrative:
    "The recall repair on the fuel injectors was done at the dealer in May. Two weeks later the engine stalled again on the highway and the check engine light came on.",
};

async function probe(label: string, req: LlmRequest, check: (r: Awaited<ReturnType<LiteLlmClient["complete"]>>) => string) {
  try {
    const r = await client.complete(req);
    const t = telemetry.at(-1)!;
    console.log(`  ${label.padEnd(34)} OK   tools=[${r.toolCalls.map((c) => c.name).join(", ")}]  ${check(r)}  tokens ${t.tokensIn}/${t.tokensOut}  cost ${t.costUsd ?? "n/a"}  ${t.ms} ms`);
    return true;
  } catch (e) {
    const t = telemetry.at(-1);
    console.log(`  ${label.padEnd(34)} FAIL ${(e as Error).name}: ${(e as Error).message}${t ? `  ${t.ms} ms` : ""}`);
    return false;
  }
}

async function main() {
  console.log(`Gateway: ${host}`);
  console.log(`Key: ${apiKey ? `set (${apiKey.length} chars, not shown)` : "MISSING"}`);
  console.log(`Kill switch (AUTELLIO_LIVE_ENABLED): ${process.env.AUTELLIO_LIVE_ENABLED ?? "(unset)"} — bypassed for this probe only\n`);

  const models = await gatewayGet("/v1/models");
  const ids = ((models.json as { data?: { id: string }[] })?.data ?? []).map((m) => m.id);
  console.log(`GET /v1/models → HTTP ${models.status}; ids: ${ids.join(", ") || "(none listed)"}`);
  for (const m of Object.values(MODELS)) console.log(`  configured "${m}": ${ids.includes(m) ? "listed" : "NOT LISTED"}`);

  const key = await gatewayGet("/key/info");
  const info = (key.json as { info?: { spend?: number; max_budget?: number | null } })?.info;
  console.log(`GET /key/info → HTTP ${key.status}${info ? `; spend $${info.spend ?? "?"} of max $${info.max_budget ?? "?"}` : ""}`);
  const mi = await gatewayGet("/model/info");
  const priced = ((mi.json as { data?: { model_name: string; model_info?: { input_cost_per_token?: number; output_cost_per_token?: number } }[] })?.data ?? [])
    .filter((d) => Object.values(MODELS).includes(d.model_name as never))
    .map((d) => `${d.model_name}: in ${d.model_info?.input_cost_per_token ?? "?"}/tok, out ${d.model_info?.output_cost_per_token ?? "?"}/tok`);
  console.log(`GET /model/info → HTTP ${mi.status}${priced.length ? `; ${priced.join(" | ")}` : ""}\n`);

  console.log("Calls (max_tokens 400 each):");
  const results = [
    await probe("1. haiku forced submit_tags", {
      role: "reader", step: "probe.reader", model: MODELS.reader, temperature: 0, maxTokens: 400,
      messages: [
        { role: "system", content: READER_PROMPT },
        { role: "user", content: `Objective: tag these 1 complaints.\n<complaint odi="${SYNTHETIC_COMPLAINT.odi}">${SYNTHETIC_COMPLAINT.narrative}</complaint>\nOutput: call submit_tags with one tag per complaint.` },
      ],
      tools: [TOOL_SPECS.submit_tags], toolChoice: { name: "submit_tags" },
    }, (r) => {
      const v = validateArgs(SubmitTags, r.toolCalls.find((c) => c.name === "submit_tags")?.arguments ?? "");
      if (!v.ok) return `schema FAIL (${v.reason})`;
      const tag = v.data.tags[0];
      const g3 = tag ? gateQuote(tag, new Map([[SYNTHETIC_COMPLAINT.odi, SYNTHETIC_COMPLAINT.narrative]])) : { pass: false, reason: "no tag" };
      return `schema OK, G3 ${g3.pass ? "PASS" : `FAIL (${g3.reason})`}, recurrence=${tag?.recurrenceAfterRepair}`;
    }),
    await probe("2. sonnet forced submit_plan", {
      role: "investigator", step: "probe.plan", model: MODELS.investigator, temperature: 0.2, maxTokens: 400,
      messages: [
        { role: "system", content: INVESTIGATOR_PROMPT },
        { role: "user", content: 'Objective: plan the investigation of a synthetic 2022 test vehicle and choose one sampling strategy.\nInputs: [{"group":"FUEL","complaints":30,"complaintsRef":"E-001","recalls":1,"recallsRef":"E-002"}]\nOutput: call submit_plan. Limits: at most 3 hypotheses.' },
      ],
      tools: [TOOL_SPECS.submit_plan], toolChoice: { name: "submit_plan" },
    }, (r) => {
      const v = validateArgs(SubmitPlan, r.toolCalls.find((c) => c.name === "submit_plan")?.arguments ?? "");
      return v.ok ? `schema OK, focus=${v.data.focusComponent}, strategy=${v.data.samplingStrategy}` : `schema FAIL (${v.reason})`;
    }),
    await probe("3. sonnet auto tools (inspect|submit)", {
      role: "investigator", step: "probe.pivot", model: MODELS.investigator, temperature: 0.2, maxTokens: 400,
      messages: [
        { role: "system", content: INVESTIGATOR_PROMPT },
        { role: "user", content: 'Objective: choose up to 3 pivot options. Menu: [{"optionId":"P1","type":"ADJ_YEAR","vehicle":"2021 synthetic test vehicle","why":"Adjacent model year; not examined yet."}]\nTools: nhtsa_inspect_vehicle (up to 3 inspections). Output: call submit_pivots when done.' },
      ],
      tools: [TOOL_SPECS.nhtsa_inspect_vehicle, TOOL_SPECS.submit_pivots], toolChoice: "auto",
    }, (r) => {
      const c = r.toolCalls[0];
      if (!c) return "no tool call (text only)";
      const v = c.name === "nhtsa_inspect_vehicle" ? validateArgs(InspectVehicleArgs, c.arguments) : validateArgs(SubmitPivots, c.arguments);
      return v.ok ? `schema OK (${c.name})` : `schema FAIL (${v.reason})`;
    }),
  ];

  const total = telemetry.reduce((a, t) => ({ in: a.in + t.tokensIn, out: a.out + t.tokensOut, cost: a.cost + (t.costUsd ?? 0) }), { in: 0, out: 0, cost: 0 });
  console.log(`\nTotal: ${telemetry.length} calls, tokens ${total.in} in / ${total.out} out, reported cost $${total.cost.toFixed(5)}`);
  process.exit(results.every(Boolean) ? 0 : 1);
}

main().catch((e) => {
  console.error(`probe failed: ${(e as Error).name}`);
  process.exit(1);
});
