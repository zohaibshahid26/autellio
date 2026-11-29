"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

export interface PickerCar {
  key: string;
  make: string;
  model: string;
  year: number;
}

/**
 * Make, model and year pickers over the cars we have data for (DESIGN §6.19). Each choice narrows the
 * next, so only real combinations can be picked. "Check this car" opens its free quick check.
 */
export function CarPicker({ cars }: { cars: PickerCar[] }) {
  const router = useRouter();
  const makes = useMemo(() => [...new Set(cars.map((c) => c.make))], [cars]);
  const [make, setMake] = useState(makes[0] ?? "");
  const models = useMemo(() => [...new Set(cars.filter((c) => c.make === make).map((c) => c.model))], [cars, make]);
  const [model, setModel] = useState(models[0] ?? "");
  const years = useMemo(() => cars.filter((c) => c.make === make && c.model === model).map((c) => c.year), [cars, make, model]);
  const [year, setYear] = useState<number>(years[years.length - 1] ?? 0);
  const chosen = cars.find((c) => c.make === make && c.model === model && c.year === year);

  const select = "hit-control w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-ink";
  return (
    <form
      className="grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen) router.push(`/check/${chosen.key}`);
      }}
    >
      <label className="grid gap-1 text-small text-graphite">
        Make
        <select
          className={select}
          value={make}
          onChange={(e) => {
            const m = e.target.value;
            setMake(m);
            const firstModel = cars.find((c) => c.make === m)?.model ?? "";
            setModel(firstModel);
            const ys = cars.filter((c) => c.make === m && c.model === firstModel).map((c) => c.year);
            setYear(ys[ys.length - 1] ?? 0);
          }}
        >
          {makes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-small text-graphite">
        Model
        <select
          className={select}
          value={model}
          onChange={(e) => {
            const m = e.target.value;
            setModel(m);
            const ys = cars.filter((c) => c.make === make && c.model === m).map((c) => c.year);
            setYear(ys[ys.length - 1] ?? 0);
          }}
        >
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-small text-graphite">
        Year
        <select className={select} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={!chosen}
        className="hit-control rounded-[6px] bg-chassis px-5 py-2 font-medium text-white transition-colors duration-100 hover:bg-[color-mix(in_srgb,var(--color-chassis)_86%,black)] disabled:bg-graphite"
      >
        Check this car
      </button>
    </form>
  );
}
