"use client";

export type Mode = "replay" | "live";

/**
 * Recorded / Live segmented control (DESIGN §6.2). Both modes are open to every visitor: no passcode and
 * no per-visitor quota. The one line under it says what the chosen mode does, in plain words.
 */
export function ModeSwitch({
  mode,
  onMode,
  liveEnabled,
  speed,
  onSpeed,
  disabled,
  busy = false,
  recordedAvailable = true,
}: {
  mode: Mode;
  onMode: (m: Mode) => void;
  liveEnabled: boolean | null;
  speed: number;
  onSpeed: (s: number) => void;
  disabled: boolean;
  /** The server had no free live slot at the last attempt. */
  busy?: boolean;
  /** False for a car with no recorded run: only Live is offered. */
  recordedAvailable?: boolean;
}) {
  const liveOff = liveEnabled === false;
  const seg = (m: Mode, label: string, off: boolean) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === m}
      aria-disabled={off || disabled}
      onClick={() => !off && !disabled && onMode(m)}
      className={`px-3 py-1.5 text-small font-medium transition-colors duration-100 ${
        mode === m ? "bg-ink text-white" : off ? "cursor-not-allowed text-graphite/70" : "text-ink hover:bg-chassis-tint"
      }`}
    >
      {label}
    </button>
  );
  let helper: string;
  if (!recordedAvailable && liveOff) helper = "Live runs are switched off right now, and this car has no recorded run. Watch one of the recorded cases instead.";
  else if (!recordedAvailable && !(busy && mode === "live")) helper = "Runs the three AI agents for real on this car, right now. Takes about a minute.";
  else if (liveOff) helper = "Live runs are switched off right now. The recorded run shows the same investigation.";
  else if (busy && mode === "live") helper = "Two live runs are already going. Try again in a moment, or watch the recorded run.";
  else if (mode === "replay") helper = "Plays a real investigation that was recorded earlier. Instant and free.";
  else helper = "Runs the three AI agents for real, right now. Takes about a minute.";

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="How to run the investigation" className="inline-flex overflow-hidden rounded-[8px] border border-rule bg-sheet">
          {seg("replay", "Recorded run", !recordedAvailable)}
          {seg("live", "Live run", liveOff)}
        </div>
        {mode === "replay" ? (
          <div className="flex items-center gap-2 text-small text-graphite">
            <span id="speed-label">Speed</span>
            <div role="radiogroup" aria-labelledby="speed-label" className="inline-flex overflow-hidden rounded-[8px] border border-rule bg-sheet">
              {[1, 2, 4].map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={speed === v}
                  aria-label={`${v} times speed`}
                  aria-disabled={disabled}
                  onClick={() => !disabled && onSpeed(v)}
                  className={`tnum px-2.5 py-1.5 text-small font-medium transition-colors duration-100 ${
                    speed === v ? "bg-ink text-white" : disabled ? "cursor-not-allowed text-graphite/70" : "text-ink hover:bg-chassis-tint"
                  }`}
                >
                  {v}×
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <p className="text-small text-graphite">{helper}</p>
    </div>
  );
}
