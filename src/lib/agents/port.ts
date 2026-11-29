/**
 * The orchestrator's only view of a language model. Phase 3's `src/lib/llm.ts`
 * implements this against LiteLLM (OpenAI-compatible); tests use a scripted
 * double, so `npm test` never touches the network.
 */
export type AgentRole = "investigator" | "reader" | "skeptic";

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** JSON string, exactly as the model produced it (validated by gate G6). */
  arguments: string;
}

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface LlmRequest {
  role: AgentRole;
  /** Orchestrator step, e.g. "plan", "reader.batch1", "pivot.turn1". For logs and test doubles. */
  step: string;
  model: string;
  temperature: number;
  maxTokens: number;
  messages: ChatMessage[];
  tools: ToolSpec[];
  toolChoice: "auto" | { name: string };
  signal?: AbortSignal;
}

export interface LlmResponse {
  text: string;
  toolCalls: ToolCall[];
  usage: { inputTokens: number; outputTokens: number };
  /** Actual cost reported by the gateway (LiteLLM `x-litellm-response-cost`), if any. */
  costUsd?: number | null;
}

export interface LlmPort {
  complete(req: LlmRequest): Promise<LlmResponse>;
}

export type LlmErrorCode =
  | "BUDGET_EXHAUSTED"
  | "UPSTREAM"
  | "TIMEOUT"
  | "LIVE_DISABLED"
  | "RATE_LIMITED"
  | "CONFIG"
  | "BAD_REQUEST";

export class LlmError extends Error {
  constructor(
    public readonly code: LlmErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LlmError";
  }
}
