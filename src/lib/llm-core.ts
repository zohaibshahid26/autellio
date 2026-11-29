/**
 * LiteLLM client core (OpenAI-compatible). Implements LlmPort.
 *
 * App code must import `@/lib/llm` (which adds the `server-only` guard), never
 * this file. Local scripts and unit tests import this core directly.
 *
 * Guardrails enforced here, before any request leaves the process:
 *   - explicit model per call, restricted to the allowed list (no env fallback)
 *   - explicit max_tokens per call, bounded
 *   - kill switch (AUTELLIO_LIVE_ENABLED) unless a caller opts out (probe only)
 *   - process-wide requests-per-minute limiter (gateway limit is 60/min)
 *   - at most 2 transport retries (SDK-managed, honors retry-after), 30 s timeout
 *   - instance auto-disable on a budget-exhausted error
 * Telemetry logs model, tokens, latency, and cost; never prompts, keys, or URLs with secrets.
 */
import OpenAI from "openai";
import type { LlmPort, LlmRequest, LlmResponse, ChatMessage, ToolCall } from "./agents/port";
import { LlmError } from "./agents/port";
import { LLM_MAX_RETRIES, LLM_TIMEOUT_MS, MODELS, MODEL_CAPABILITIES } from "./config";

export const ALLOWED_MODELS: readonly string[] = [...new Set(Object.values(MODELS))];
export const MAX_TOKENS_LIMIT = 4_000;
export const GATEWAY_RPM_LIMIT = 60;
/** Stay a little under the gateway's 60/min. */
export const DEFAULT_RPM = 50;

export interface TelemetryLine {
  event: "llm.call";
  role: string;
  step: string;
  model: string;
  ok: boolean;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  error?: string;
}

export interface LiteLlmOptions {
  baseURL: string;
  apiKey: string;
  /** Kill switch. Checked before every request when `enforceKillSwitch` is true. */
  isLiveEnabled: () => boolean;
  enforceKillSwitch?: boolean;
  maxRetries?: number;
  timeoutMs?: number;
  limiter?: RpmLimiter;
  log?: (line: TelemetryLine) => void;
  /** Injected transport for unit tests. */
  fetch?: typeof fetch;
  allowedModels?: readonly string[];
}

/** Sliding one-minute window shared across concurrent runs in this process. */
export class RpmLimiter {
  private stamps: number[] = [];
  constructor(
    readonly rpm: number = DEFAULT_RPM,
    private readonly maxWaitMs = 5_000,
    private readonly now: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async acquire(): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const t = this.now();
      this.stamps = this.stamps.filter((s) => t - s < 60_000);
      if (this.stamps.length < this.rpm) {
        this.stamps.push(t);
        return;
      }
      const wait = 60_000 - (t - this.stamps[0]);
      if (wait > this.maxWaitMs || attempt === 1) break;
      await this.sleep(wait);
    }
    throw new LlmError("RATE_LIMITED", `more than ${this.rpm} model requests in one minute`);
  }
}

/** Process-wide limiter used by the app (one per server instance). */
export const sharedLimiter = new RpmLimiter();

type OAMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

function toOpenAIMessages(messages: ChatMessage[]): OAMessage[] {
  return messages.map((m): OAMessage => {
    switch (m.role) {
      case "system":
      case "user":
        return { role: m.role, content: m.content };
      case "assistant":
        return {
          role: "assistant",
          content: m.content,
          ...(m.toolCalls?.length
            ? { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: "function" as const, function: { name: t.name, arguments: t.arguments } })) }
            : {}),
        };
      case "tool":
        return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    }
  });
}

type OAToolChoice = "auto" | { type: "function"; function: { name: string } };

/**
 * Models that can't be forced to a tool (see MODEL_CAPABILITIES) get "auto"
 * plus an explicit final instruction. Callers already offer only the submit
 * tool on forced turns, and gate G6 validates whatever comes back.
 */
export function adaptToolChoice(req: LlmRequest): { messages: ChatMessage[]; toolChoice: OAToolChoice } {
  if (req.toolChoice === "auto") return { messages: req.messages, toolChoice: "auto" };
  const canForce = MODEL_CAPABILITIES[req.model]?.forcedToolChoice ?? false;
  if (canForce) return { messages: req.messages, toolChoice: { type: "function", function: { name: req.toolChoice.name } } };
  return {
    messages: [...req.messages, { role: "user", content: `Call the ${req.toolChoice.name} tool now. Reply only with that tool call.` }],
    toolChoice: "auto",
  };
}

function isBudgetError(e: InstanceType<typeof OpenAI.APIError>): boolean {
  const text = `${e.message ?? ""} ${JSON.stringify(e.error ?? "")}`;
  return e.status === 401 || e.status === 403 || /budget|exceeded.*spend|max_budget|spend limit/i.test(text);
}

export class LiteLlmClient implements LlmPort {
  private readonly client: OpenAI;
  private readonly enforceKillSwitch: boolean;
  private readonly limiter: RpmLimiter;
  private readonly log: (line: TelemetryLine) => void;
  private readonly allowed: readonly string[];
  /** Set after a budget-exhausted error; every later call fails fast. */
  private budgetExhausted = false;

  constructor(private readonly opts: LiteLlmOptions) {
    if (!opts.baseURL || !/^https?:\/\//.test(opts.baseURL)) throw new LlmError("CONFIG", "LITELLM_BASE_URL is missing or invalid");
    if (!opts.apiKey) throw new LlmError("CONFIG", "LITELLM_API_KEY is missing");
    this.client = new OpenAI({
      baseURL: opts.baseURL,
      apiKey: opts.apiKey,
      maxRetries: Math.min(opts.maxRetries ?? LLM_MAX_RETRIES, LLM_MAX_RETRIES),
      timeout: opts.timeoutMs ?? LLM_TIMEOUT_MS,
      ...(opts.fetch ? { fetch: opts.fetch } : {}),
    });
    this.enforceKillSwitch = opts.enforceKillSwitch ?? true;
    this.limiter = opts.limiter ?? sharedLimiter;
    this.log = opts.log ?? ((line) => console.info(JSON.stringify(line)));
    this.allowed = opts.allowedModels ?? ALLOWED_MODELS;
  }

  get disabled(): boolean {
    return this.budgetExhausted;
  }

  async complete(req: LlmRequest): Promise<LlmResponse> {
    // ---- guardrails before anything leaves the process ----
    if (!req.model || !this.allowed.includes(req.model)) {
      throw new LlmError("BAD_REQUEST", `model must be one of: ${this.allowed.join(", ")}`);
    }
    if (!Number.isInteger(req.maxTokens) || req.maxTokens < 1 || req.maxTokens > MAX_TOKENS_LIMIT) {
      throw new LlmError("BAD_REQUEST", `maxTokens must be an integer from 1 to ${MAX_TOKENS_LIMIT}`);
    }
    if (this.budgetExhausted) throw new LlmError("BUDGET_EXHAUSTED", "the LiteLLM budget is exhausted");
    if (this.enforceKillSwitch && !this.opts.isLiveEnabled()) throw new LlmError("LIVE_DISABLED", "live runs are switched off");
    await this.limiter.acquire();

    const started = Date.now();
    const line: TelemetryLine = { event: "llm.call", role: req.role, step: req.step, model: req.model, ok: false, ms: 0, tokensIn: 0, tokensOut: 0, costUsd: null };
    const { messages, toolChoice } = adaptToolChoice(req);
    // Per-model gateway parameters (e.g. Sonnet's thinking mode); passed through to LiteLLM as-is.
    const caps = MODEL_CAPABILITIES[req.model];
    const extraBody = caps?.extraBody ?? {};
    try {
      const { data, response } = await this.client.chat.completions
        .create(
          {
            model: req.model,
            messages: toOpenAIMessages(messages),
            max_tokens: req.maxTokens,
            ...(caps?.omitTemperature ? {} : { temperature: req.temperature }),
            ...(req.tools.length
              ? {
                  tools: req.tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.parameters } })),
                  tool_choice: toolChoice,
                }
              : {}),
            ...(extraBody as object),
          } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
          { signal: req.signal },
        )
        .withResponse();

      const message = data.choices[0]?.message;
      const toolCalls: ToolCall[] = (message?.tool_calls ?? [])
        .filter((t) => t.type === "function")
        .map((t) => {
          const fn = (t as { id: string; function: { name: string; arguments: string } });
          return { id: fn.id, name: fn.function.name, arguments: fn.function.arguments ?? "" };
        });
      const header = response.headers.get("x-litellm-response-cost");
      const cost = header !== null && header !== "" && Number.isFinite(Number(header)) ? Number(header) : null;
      const usage = { inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 };
      Object.assign(line, { ok: true, tokensIn: usage.inputTokens, tokensOut: usage.outputTokens, costUsd: cost });
      return { text: typeof message?.content === "string" ? message.content : "", toolCalls, usage, costUsd: cost };
    } catch (e) {
      if (e instanceof OpenAI.APIUserAbortError || req.signal?.aborted) {
        line.error = "ABORTED";
        throw e;
      }
      let mapped: LlmError;
      if (e instanceof OpenAI.APIConnectionTimeoutError) mapped = new LlmError("TIMEOUT", "the model gateway timed out");
      else if (e instanceof OpenAI.APIError && isBudgetError(e)) {
        this.budgetExhausted = true;
        mapped = new LlmError("BUDGET_EXHAUSTED", `the model gateway refused the key (HTTP ${e.status ?? "?"})`);
      } else if (e instanceof OpenAI.APIError) mapped = new LlmError("UPSTREAM", `the model gateway returned HTTP ${e.status ?? "?"}`);
      else mapped = new LlmError("UPSTREAM", "the model gateway could not be reached");
      // Upstream bodies are never forwarded: they could echo request details.
      line.error = mapped.code;
      throw mapped;
    } finally {
      line.ms = Date.now() - started;
      this.log(line);
    }
  }
}

/** Read gateway settings from the environment. Never logs or returns the key outside the client. */
export function liteLlmFromEnv(opts: Omit<LiteLlmOptions, "baseURL" | "apiKey">): LiteLlmClient {
  return new LiteLlmClient({
    ...opts,
    baseURL: process.env.LITELLM_BASE_URL ?? "",
    apiKey: process.env.LITELLM_API_KEY ?? "",
  });
}
