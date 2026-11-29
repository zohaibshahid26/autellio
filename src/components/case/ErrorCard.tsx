"use client";

/** What happened, then what to do (DESIGN §6.11). Never a stack trace. */
export function ErrorCard({ message, onPlay }: { message: string; onPlay?: () => void }) {
  return (
    <div role="alert" className="rounded-[4px] border border-l-4 border-rule border-l-graphite bg-sheet p-5">
      <p>{message}</p>
      {onPlay ? (
        <button type="button" onClick={onPlay} className="mt-3 rounded-[6px] bg-chassis px-4 py-2 text-small font-medium text-white">
          Play investigation
        </button>
      ) : null}
    </div>
  );
}
