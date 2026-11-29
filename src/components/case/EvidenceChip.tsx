"use client";

/** A ledger id, ODI number, or campaign number as a button (DESIGN §6.7–6.8). `pressed` marks the evidence that is selected. */
export function EvidenceChip({
  label,
  onClick,
  ariaLabel,
  tone = "chassis",
  pressed,
}: {
  label: string;
  onClick: (el: HTMLButtonElement) => void;
  ariaLabel: string;
  tone?: "chassis" | "graphite";
  pressed?: boolean;
}) {
  const look = pressed
    ? "border-chassis bg-chassis-tint text-chassis"
    : tone === "chassis"
      ? "border-chassis/60 text-chassis hover:border-chassis hover:bg-chassis-tint"
      : "border-rule text-graphite hover:border-graphite hover:text-ink";
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget)}
      aria-label={ariaLabel}
      aria-pressed={pressed === undefined ? undefined : pressed}
      className={`hit-chip code inline-flex shrink-0 items-center whitespace-nowrap rounded-[4px] border px-1.5 text-[13px] leading-[22px] transition-colors duration-100 ${look}`}
    >
      {label}
    </button>
  );
}
