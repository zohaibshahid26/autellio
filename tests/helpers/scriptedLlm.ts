// Scripted LLM double: implements LlmPort with deterministic, step-keyed
// responses. Records every request so tests can assert on what each agent saw.
// No network, no LiteLLM (CLAUDE.md: tests make zero LLM calls).
import type { LlmPort, LlmRequest, LlmResponse, ToolCall } from "@/lib/agents/port";

export type StepKind = "plan" | "reader" | "pivot" | "brief" | "review" | "revise" | "recheck";
export type Handler = (req: LlmRequest, llm: ScriptedLlm) => LlmResponse | Promise<LlmResponse>;

export const HYPOTHESIS = "Fuel complaints may continue after the 22V000010 remedy (hypothesis text marker).";
export const RATIONALE = "Recall names this year; tests whether the pattern repeats (rationale text marker).";

let callSeq = 0;
export function submit(name: string, args: unknown, extraCalls: ToolCall[] = []): LlmResponse {
  return {
    text: "",
    toolCalls: [...extraCalls, { id: `call_${++callSeq}`, name, arguments: JSON.stringify(args) }],
    usage: { inputTokens: 500, outputTokens: 100 },
  };
}
export function tools(calls: { name: string; args: unknown }[]): LlmResponse {
  return {
    text: "",
    toolCalls: calls.map((c) => ({ id: `call_${++callSeq}`, name: c.name, arguments: JSON.stringify(c.args) })),
    usage: { inputTokens: 500, outputTokens: 100 },
  };
}

function lastUser(req: LlmRequest): string {
  const users = req.messages.filter((m) => m.role === "user");
  return (users[0] as { content: string } | undefined)?.content ?? "";
}

function ledgerIndex(req: LlmRequest): { id: string; label: string; value: number | string }[] {
  return lastUser(req)
    .split("\n")
    .map((l) => /^(E-\d{3}) \| (.*) \| (.*)$/.exec(l))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ id: m[1], label: m[2], value: /^-?\d+(\.\d+)?$/.test(m[3]) ? Number(m[3]) : m[3] }));
}

export const DEFAULTS: Record<StepKind, Handler> = {
  plan: () => submit("submit_plan", { focusComponent: "FUEL", hypotheses: [{ check: "B", text: HYPOTHESIS }], samplingStrategy: "post_remedy" }),
  reader: (req) => {
    const tags = [...lastUser(req).matchAll(/<complaint odi="(\d+)">([\s\S]*?)<\/complaint>/g)].map(([, odi, text]) => ({
      odi,
      failureMode: "stall_or_power_loss",
      repairMentioned: /repair/i.test(text),
      recurrenceAfterRepair: /again/i.test(text),
      quote: text.slice(0, 40).trim(),
    }));
    return submit("submit_tags", { tags });
  },
  pivot: (req) =>
    req.step.endsWith("turn1")
      ? tools([{ name: "nhtsa_inspect_vehicle", args: { optionId: "P1" } }])
      : submit("submit_pivots", { chosen: [{ optionId: "P1", rationale: RATIONALE }], stop: true }),
  brief: (req) => {
    const idx = ledgerIndex(req);
    const b = idx.find((e) => e.label.startsWith("Complaints after the remedy date that mention a recall repair, 2022"))!;
    const c = idx.find((e) => e.label.startsWith("Months with at least one complaint, 2022"))!;
    return submit("submit_brief", {
      claims: [
        { text: `${b.value} complaints filed after the estimated remedy date mention a recall repair.`, ledgerRefs: [b.id], check: "B" },
        { text: "About 40% of owners report this.", ledgerRefs: [b.id] }, // dropped by G2 (percent)
        { text: "The injector leak caused the stalls.", ledgerRefs: [b.id] }, // dropped by G4 (causal)
        { text: `Complaints were filed in ${c.value} different months.`, ledgerRefs: [c.id], check: "C" },
      ],
    });
  },
  review: (req) => {
    if (req.step.endsWith("turn1")) {
      const checkId = /"checkId":"(B:[A-Z0-9_]+)"/.exec(lastUser(req))?.[1] ?? "B:FORD_ESCAPE_2022";
      return tools([{ name: "case_recheck", args: { checkId } }]);
    }
    return submit("submit_review", {
      objections: [
        { severity: "high", kind: "reporting_spike", text: "Post-remedy complaints may be due to reporting after the recall announcement.", targets: ["C1"] },
        { severity: "low", kind: "missing_denominator", text: "No sales denominator is available, so counts are not rates.", targets: ["C1"] },
      ],
    });
  },
  revise: (req) => {
    const idx = ledgerIndex(req);
    const b = idx.find((e) => e.label.startsWith("Complaints after the remedy date that mention a recall repair, 2022"))!;
    return submit("submit_brief", {
      claims: [{ text: `${b.value} complaints filed after the estimated remedy date mention a recall repair; no sales denominator is available.`, ledgerRefs: [b.id], check: "B" }],
      addressedObjections: ["O1"],
    });
  },
  recheck: () => submit("submit_recheck", { results: [{ objectionId: "O1", resolved: true, reason: "Qualified." }, { objectionId: "O2", resolved: false, reason: "Still no denominator." }] }),
};

export class ScriptedLlm implements LlmPort {
  readonly requests: LlmRequest[] = [];
  constructor(private readonly overrides: Partial<Record<StepKind, Handler>> = {}) {}

  kindOf(req: LlmRequest): StepKind {
    return req.step.split(".")[0] as StepKind;
  }

  async complete(req: LlmRequest): Promise<LlmResponse> {
    this.requests.push(JSON.parse(JSON.stringify({ ...req, signal: undefined })));
    const kind = this.kindOf(req);
    const handler = this.overrides[kind] ?? DEFAULTS[kind];
    if (!handler) throw new Error(`no handler for step ${req.step}`);
    return handler(req, this);
  }

  kinds(): StepKind[] {
    return this.requests.map((r) => this.kindOf(r));
  }
}
