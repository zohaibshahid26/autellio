"use client";

export type Mode = "replay" | "live";

/** Replay ($0) / Live segmented control (DESIGN §6.2). */
export function ModeSwitch({
  mode,
  onMode,
  liveEnabled,
  speed,
  onSpeed,
  disabled,
  rateLimitedMin,
  passcodeRequired = false,
  passcode = "",
  onPasscode,
  passcodeError = false,
}: {
  mode: Mode;
  onMode: (m: Mode) => void;
  liveEnabled: boolean | null;
  speed: number;
  onSpeed: (s: number) => void;
  disabled: boolean;
  rateLimitedMin: number | null;
  passcodeRequired?: boolean;
  passcode?: string;
  onPasscode?: (v: string) => void;
  passcodeError?: boolean;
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
  if (rateLimitedMin !== null) helper = `You've used 3 live runs this hour. Replay is available now, or try live again in ${rateLimitedMin} min.`;
  else if (liveOff) helper = "Live runs are switched off to protect the shared budget. Replays show the same investigation.";
  else if (mode === "replay") helper = "Plays a recorded investigation. Costs nothing.";
  else helper = "Runs the agents now. Uses about $0.20 of the shared budget.";

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Investigation mode" className="inline-flex overflow-hidden rounded-[8px] border border-rule bg-sheet">
          {seg("replay", "Recorded (free)", false)}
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
        ) : passcodeRequired && !liveOff ? (
          <label className="flex items-center gap-2 text-small text-graphite">
            Passcode
            <input
              type="password"
              autoComplete="off"
              value={passcode}
              onChange={(e) => onPasscode?.(e.target.value)}
              disabled={disabled}
              aria-invalid={passcodeError}
              aria-describedby="passcode-help"
              className={`hit-control w-44 rounded-[8px] border bg-sheet px-2 py-1 text-ink ${passcodeError ? "border-redpencil" : "border-field"}`}
            />
          </label>
        ) : null}
      </div>
      <p id="passcode-help" className="text-small text-graphite">
        {mode === "live" && passcodeRequired && !liveOff && rateLimitedMin === null
          ? passcodeError
            ? "That passcode didn't match. It's in the submission notes. Replays need no passcode."
            : "Live runs spend the shared budget, so they need the passcode from the submission notes."
          : helper}
      </p>
    </div>
  );
}
