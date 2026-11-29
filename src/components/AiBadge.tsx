/**
 * Marks an actor as an AI agent (DESIGN §6.29), so a reader can tell the agents from deterministic code
 * at a glance. A word, not an icon; chassis outline on light surfaces.
 */
export function AiBadge({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <span
      className={`inline-flex items-center rounded-[4px] border px-1.5 py-px text-[0.6875rem] font-semibold leading-4 ${
        tone === "dark" ? "border-night-link/60 text-night-link" : "border-chassis/40 bg-chassis-tint text-chassis"
      }`}
    >
      AI agent
    </span>
  );
}
