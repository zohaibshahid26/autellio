"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { findMake, findModel, splitYear } from "@/lib/client/carQuery";

const keyOf = (year: number, make: string, model: string) => `${make}_${model}_${year}`.replace(/[^A-Z0-9_]/g, "_");

async function list(url: string, field: string): Promise<string[]> {
  const r = await fetch(url);
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown> & { message?: string };
  if (!r.ok) throw new Error(body.message ?? "The car list couldn't be loaded. Try again in a moment.");
  return (body[field] as string[]) ?? [];
}

/**
 * Type a car and go (DESIGN §6.31): one search bar with the button inside it, and one-click example cars.
 * "2020 Toyota Camry" is matched against NHTSA's own year, make and model lists, then the car's quick check
 * opens. The button is never greyed out: an empty or unclear entry gets a plain note saying what to add.
 */
export function QuickCarInput({
  bundledKeys,
  tone = "light",
  examples = [],
  autoFocus = false,
  wide = false,
}: {
  bundledKeys: string[];
  tone?: "light" | "dark";
  /** Example cars shown as one-click buttons, e.g. "2022 Ford Escape". */
  examples?: string[];
  autoFocus?: boolean;
  /** Fill the container instead of the default 38rem. */
  wide?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const go = async (query: string) => {
    if (!query.trim()) return setNote("Type a model year, make and model, for example 2020 Toyota Camry.");
    const { year, rest } = splitYear(query, new Date().getFullYear());
    if (!year) return setNote("Add the model year, for example 2020 Toyota Camry.");
    if (!rest) return setNote("Add the make and model, for example 2020 Toyota Camry.");
    setBusy(true);
    setNote(null);
    try {
      const makes = await list(`/api/vehicles?year=${year}`, "makes");
      const m = findMake(rest, makes);
      if (!m) return setNote(`NHTSA lists no make called "${rest}" for ${year}. Check the spelling.`);
      const models = await list(`/api/vehicles?year=${year}&make=${encodeURIComponent(m.make)}`, "models");
      if (!m.remaining) return setNote(`Which ${m.make} model? For example ${year} ${m.make} ${models[0] ?? ""}`.trim() + ".");
      const model = findModel(m.remaining, models);
      if (!model) {
        const some = models.slice(0, 4).join(", ");
        return setNote(`No ${year} ${m.make} "${m.remaining}" in NHTSA's lists.${some ? ` Try ${some}.` : ""}`);
      }
      const key = keyOf(year, m.make, model);
      router.push(bundledKeys.includes(key) ? `/check/${key}` : `/car?${new URLSearchParams({ year: String(year), make: m.make, model })}`);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const dark = tone === "dark";
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        void go(text);
      }}
      className={`w-full ${wide ? "" : "max-w-[38rem]"}`}
    >
      <label htmlFor={id} className="sr-only">
        Type any car
      </label>
      <div
        className={`flex items-center gap-2 rounded-[12px] p-1.5 transition-shadow duration-150 ${
          dark
            ? "bg-white shadow-[0_16px_40px_-16px_rgb(0_0_0/0.7)] focus-within:ring-2 focus-within:ring-chassis focus-within:ring-offset-2 focus-within:ring-offset-night"
            : "hairline-shadow border border-field bg-sheet focus-within:border-chassis focus-within:ring-[3px] focus-within:ring-chassis/20"
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="ml-2.5 size-5 shrink-0 text-graphite">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          id={id}
          type="search"
          value={text}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setNote(null);
          }}
          placeholder="Type a car, e.g. 2020 Toyota Camry"
          aria-describedby={note ? `${id}-note` : undefined}
          className="h-11 min-w-0 flex-1 bg-transparent px-1 text-[1.0625rem] text-ink outline-none placeholder:text-graphite/80"
        />
        <button type="submit" disabled={busy} className="btn btn-primary h-11 shrink-0 px-4 sm:px-5">
          {busy ? "Finding…" : "Check car"}
        </button>
      </div>
      {note ? (
        <p id={`${id}-note`} role="status" className={`mt-2 text-small ${dark ? "text-white" : "text-ink"}`}>
          {note}
        </p>
      ) : null}
      {examples.length ? (
        <div className={`mt-3 flex flex-wrap items-center gap-2 text-small ${dark ? "text-night-muted" : "text-graphite"}`}>
          <span>Try</span>
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={busy}
              onClick={() => {
                setText(ex);
                void go(ex);
              }}
              className={`hit-chip rounded-[6px] border px-2.5 py-1 transition-colors duration-100 ${
                dark ? "border-white/25 text-white hover:border-white/60 hover:bg-white/10" : "border-rule bg-sheet text-ink hover:bg-chassis-tint"
              }`}
            >
              {ex}
            </button>
          ))}
        </div>
      ) : null}
    </form>
  );
}
