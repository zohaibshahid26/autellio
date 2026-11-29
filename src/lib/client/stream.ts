/**
 * Browser-side SSE reader for both live (POST) and replay (GET) streams.
 * EventSource can't POST, so both use fetch + ReadableStream (ARCHITECTURE §4).
 */
import type { AutellioEvent, ErrorCode } from "../events/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "NETWORK",
    message: string,
    readonly replayUrl?: string,
    readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Feed decoded text in; get complete events out. Keeps partial frames between chunks. */
export class SseParser {
  private buffer = "";
  push(chunk: string): AutellioEvent[] {
    this.buffer += chunk.replace(/\r\n/g, "\n");
    const out: AutellioEvent[] = [];
    let idx: number;
    while ((idx = this.buffer.indexOf("\n\n")) >= 0) {
      const block = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      const data = block
        .split("\n")
        .filter((l) => l.startsWith("data: "))
        .map((l) => l.slice(6))
        .join("\n");
      if (!data) continue; // heartbeat or comment
      try {
        out.push(JSON.parse(data) as AutellioEvent);
      } catch {
        /* skip a malformed frame rather than breaking the run view */
      }
    }
    return out;
  }
}

export async function streamEvents(
  url: string,
  init: RequestInit,
  onEvent: (e: AutellioEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal, headers: { accept: "text/event-stream", ...(init.headers ?? {}) } });
  } catch {
    if (signal.aborted) return;
    throw new ApiError(0, "NETWORK", "The connection to Autellio was interrupted.");
  }
  if (!res.ok || !res.body) {
    let body: { code?: ErrorCode; message?: string; replayUrl?: string; retryAfterSec?: number } = {};
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, body.code ?? "INTERNAL", body.message ?? "The request didn't complete.", body.replayUrl, body.retryAfterSec);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const e of parser.push(decoder.decode(value, { stream: true }))) onEvent(e);
    }
  } catch {
    if (!signal.aborted) throw new ApiError(0, "NETWORK", "The stream stopped before the investigation finished.");
  }
}
