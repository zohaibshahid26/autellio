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
 * Type a car and go (DESIGN §6.29): "2020 Toyota Camry" is matched against NHTSA's own year, make and
 * model lists, then opens the car's quick check. Every miss says what to change. Works on the dark hero
 * band and on light pages.
 */
export function QuickCarInput({ bundledKeys, tone = "light", autoFocus = false }: { bundledKeys: string[]; tone?: "light" | "dark"; autoFocus?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const go = async () => {
    const { year, rest } = splitYear(text, new Date().getFullYear());
    if (!year) return setNote("Add the model year, for example 2020 Toyota Camry.");
    if (!rest) return setNote("Add the make and model, for example 2020 Toyota Camry.");
    setBusy(true);
    setNote(null);
    try {
      const makes = await list(`/api/vehicles?year=${year}`, "makes");
      const m = findMake(rest, makes);
      if (!m) return setNote(`NHTSA lists no make called "${rest}" for ${year}. Check the spelling, or pick from the lists.`);
      const models = await list(`/api/vehicles?year=${year}&make=${encodeURIComponent(m.make)}`, "models");
      if (!m.remaining) return setNote(`Which ${m.make} model? For example ${year} ${m.make} ${models[0] ?? ""}`.trim() + ".");
      const model = findModel(m.remaining, models);
      if (!model) {
        const some = models.slice(0, 4).join(", ");
        return setNote(`No ${year} ${m.make} "${m.remaining}" has complaints with NHTSA.${some ? ` Try ${some}.` : ""}`);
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
        void go();
      }}
      className="w-full max-w-[36rem]"
    >
      <label htmlFor={id} className={`text-small font-medium ${dark ? "text-white" : "text-ink"}`}>
        Type any car
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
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
          placeholder="For example 2020 Toyota Camry"
          aria-describedby={`${id}-note`}
          className={`field h-12 min-w-0 flex-1 text-[1.0625rem] ${dark ? "border-white/30 bg-white text-ink" : ""}`}
        />
        <button type="submit" disabled={busy || !text.trim()} className="btn btn-primary btn-lg h-12 shrink-0">
          {busy ? "Finding the car…" : "Check this car"}
        </button>
      </div>
      <p id={`${id}-note`} aria-live="polite" className={`mt-2 min-h-5 text-small ${note ? (dark ? "text-white" : "text-ink") : dark ? "text-night-muted" : "text-graphite"}`}>
        {note ?? "Any year, make and model owners have filed complaints about with NHTSA."}
      </p>
    </form>
  );
}
