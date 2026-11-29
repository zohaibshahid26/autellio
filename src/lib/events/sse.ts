/**
 * Server-Sent Events encoding (ARCHITECTURE §4). Frames are
 * `id: {seq}\nevent: {type}\ndata: {json}\n\n`, plus a `: hb` comment every 15 s.
 * The stream closes when the producer finishes, and aborts the producer if the
 * client disconnects.
 */
import { REPLAY } from "../config";
import type { AutellioEvent } from "./types";

export const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

/** One SSE frame. JSON.stringify never emits raw newlines, so `data:` is a single line. */
export function sseFrame(e: AutellioEvent): string {
  return `id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
}

export const HEARTBEAT_FRAME = ": hb\n\n";

export type Producer = (send: (e: AutellioEvent) => void, signal: AbortSignal) => Promise<void>;

export interface SseStreamOptions {
  heartbeatMs?: number;
  /** Abort from the request (client disconnect). */
  signal?: AbortSignal;
  onClose?: () => void;
}

export function sseStream(producer: Producer, opts: SseStreamOptions = {}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const internal = new AbortController();
  const onUpstreamAbort = () => internal.abort();
  opts.signal?.addEventListener("abort", onUpstreamAbort, { once: true });
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const cleanup = () => {
    if (heartbeat) clearInterval(heartbeat);
    opts.signal?.removeEventListener("abort", onUpstreamAbort);
    if (!closed) {
      closed = true;
      opts.onClose?.();
    }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => {
        if (closed || internal.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          internal.abort(); // stream already closed by the client
        }
      };
      heartbeat = setInterval(() => write(HEARTBEAT_FRAME), opts.heartbeatMs ?? REPLAY.HEARTBEAT_MS);
      producer((e) => write(sseFrame(e)), internal.signal)
        .catch(() => {
          /* producers report their own errors as run.error events */
        })
        .finally(() => {
          cleanup();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        });
    },
    cancel() {
      internal.abort();
      cleanup();
    },
  });
}

/** Parse an SSE byte stream back into events (client reader and tests). Ignores comments. */
export function parseSse(text: string): AutellioEvent[] {
  const events: AutellioEvent[] = [];
  for (const block of text.split("\n\n")) {
    const data = block
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .join("\n");
    if (data) events.push(JSON.parse(data) as AutellioEvent);
  }
  return events;
}
