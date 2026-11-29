"use client";

/** What happened, then what to do (DESIGN §6.11). Never a stack trace. */
export function ErrorCard({ message, onPlay }: { message: string; onPlay?: () => void }) {
  return (
    <div role="alert" className="panel border-l-4 border-l-graphite p-5">
      <p>{message}</p>
      {onPlay ? (
        <button type="button" onClick={onPlay} className="btn btn-primary mt-3">
          Play investigation
        </button>
      ) : null}
    </div>
  );
}
