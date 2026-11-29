/**
 * The app's only entry point to the model gateway. `server-only` makes any
 * import from a client component a build error, so the key can never reach
 * the browser. One client per server instance; the kill switch is enforced on
 * every call.
 */
import "server-only";
import type { LlmPort } from "./agents/port";
import { isLiveEnabled } from "./config";
import { liteLlmFromEnv, type LiteLlmClient } from "./llm-core";

let client: LiteLlmClient | null = null;

export function getLlm(): LlmPort {
  client ??= liteLlmFromEnv({ isLiveEnabled, enforceKillSwitch: true });
  return client;
}

/** True after the gateway refused the key for budget reasons (instance auto-disable). */
export function isBudgetExhausted(): boolean {
  return client?.disabled ?? false;
}

export { LlmError } from "./agents/port";
