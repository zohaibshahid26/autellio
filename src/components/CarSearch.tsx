"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NhtsaText, Term } from "./Term";

type Load<T> = { state: "idle" } | { state: "loading" } | { state: "ready"; items: T[] } | { state: "error"; message: string };

const keyOf = (year: string, make: string, model: string) => `${make}_${model}_${year}`.replace(/[^A-Z0-9_]/g, "_");

async function getList<T>(url: string, field: string, signal: AbortSignal): Promise<T[]> {
  const r = await fetch(url, { signal });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown> & { message?: string };
  if (!r.ok) throw new Error(body.message ?? "That list couldn't be loaded. Try again in a moment.");
  return (body[field] as T[]) ?? [];
}

/**
 * Search any car (DESIGN §6.27): pick a model year, then a make, then a model, from NHTSA's own lists, so
 * only real cars can be chosen. A car with bundled data opens its prerendered quick check; any other car
 * opens the live quick check, which fetches its NHTSA data on demand.
 */
export function CarSearch({ bundledKeys }: { bundledKeys: string[] }) {
  const router = useRouter();
  const [years, setYears] = useState<Load<number>>({ state: "loading" });
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [makes, setMakes] = useState<Load<string>>({ state: "idle" });
  const [models, setModels] = useState<Load<string>>({ state: "idle" });

  // Years come from the server (1995 to next model year), so nothing time-dependent renders at build time.
  useEffect(() => {
    const ac = new AbortController();
    getList<number>("/api/vehicles", "years", ac.signal)
      .then((items) => setYears({ state: "ready", items }))
      .catch((e: Error) => !ac.signal.aborted && setYears({ state: "error", message: e.message }));
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (!year) return;
    const ac = new AbortController();
    const t = window.setTimeout(() => setMakes({ state: "loading" }), 0);
    getList<string>(`/api/vehicles?year=${year}`, "makes", ac.signal)
      .then((items) => setMakes({ state: "ready", items }))
      .catch((e: Error) => !ac.signal.aborted && setMakes({ state: "error", message: e.message }));
    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [year]);

  useEffect(() => {
    if (!year || !make) return;
    const ac = new AbortController();
    const t = window.setTimeout(() => setModels({ state: "loading" }), 0);
    getList<string>(`/api/vehicles?year=${year}&make=${encodeURIComponent(make)}`, "models", ac.signal)
      .then((items) => setModels({ state: "ready", items }))
      .catch((e: Error) => !ac.signal.aborted && setModels({ state: "error", message: e.message }));
    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [year, make]);

  const [missing, setMissing] = useState<string | null>(null);
  const go = () => {
    // The button is never disabled: a missing choice gets a note naming it.
    if (!year || !make || !model) {
      setMissing(!year ? "Choose a model year first." : !make ? "Choose a make next." : "Choose a model to finish.");
      return;
    }
    setMissing(null);
    const key = keyOf(year, make, model);
    if (bundledKeys.includes(key)) router.push(`/check/${key}`);
    else router.push(`/car?${new URLSearchParams({ year, make, model })}`);
  };

  const error = years.state === "error" ? years.message : makes.state === "error" ? makes.message : models.state === "error" ? models.message : null;
  const select = "field h-11 w-full";

  return (
    <form
      className="panel grid gap-4 p-5 md:grid-cols-[repeat(3,minmax(0,1fr))_auto] md:items-end"
      aria-label="Pick a car from NHTSA's lists"
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      aria-describedby="car-search-help"
    >
      <h2 className="font-medium md:col-span-4">Or pick it from <Term term="NHTSA">NHTSA</Term>&apos;s lists</h2>
      <label className="grid gap-1.5 text-small font-medium text-graphite">
        Model year
        <select
          className={select}
          value={year}
          disabled={years.state !== "ready"}
          onChange={(e) => {
            setYear(e.target.value);
            setMissing(null);
            setMake("");
            setModel("");
            setMakes({ state: "idle" });
            setModels({ state: "idle" });
          }}
        >
          <option value="">{years.state === "loading" ? "Loading years…" : "Choose a year"}</option>
          {years.state === "ready"
            ? years.items.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))
            : null}
        </select>
      </label>
      <label className="grid gap-1.5 text-small font-medium text-graphite">
        Make
        <select
          className={select}
          value={make}
          disabled={makes.state !== "ready"}
          onChange={(e) => {
            setMake(e.target.value);
            setMissing(null);
            setModel("");
            setModels({ state: "idle" });
          }}
        >
          <option value="">{makes.state === "loading" ? "Loading makes…" : "Choose a make"}</option>
          {makes.state === "ready" ? makes.items.map((m) => <option key={m} value={m}>{m}</option>) : null}
        </select>
      </label>
      <label className="grid gap-1.5 text-small font-medium text-graphite">
        Model
        <select className={select} value={model} disabled={models.state !== "ready"} onChange={(e) => {
            setModel(e.target.value);
            setMissing(null);
          }}>
          <option value="">{models.state === "loading" ? "Loading models…" : "Choose a model"}</option>
          {models.state === "ready" ? models.items.map((m) => <option key={m} value={m}>{m}</option>) : null}
        </select>
      </label>
      <button type="submit" className="btn btn-primary h-11">
        Check this car
      </button>
      <p id="car-search-help" className={`text-small md:col-span-4 ${missing || error ? "text-ink" : "text-graphite"}`} aria-live="polite">
        {missing ?? error ?? <NhtsaText>{
          (makes.state === "ready" && makes.items.length === 0
            ? "NHTSA lists no makes with complaints for that year."
            : models.state === "ready" && models.items.length === 0
              ? "NHTSA lists no models with complaints for that make and year."
              : "Any car with complaints filed with NHTSA. The lists come straight from NHTSA.")}</NhtsaText>}
      </p>
    </form>
  );
}
