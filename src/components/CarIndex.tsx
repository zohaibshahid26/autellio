"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

export interface CarRow {
  key: string;
  label: string;
  complaints: number;
  recalls: number;
  topPart: string | null;
  topPartComplaints: number;
  recordedCase: string | null;
}

/**
 * Pattern 1, List / Index (DESIGN §6.22): search, a framed table with hairlines, sortable complaint
 * counts, and rows that open the car's quick check. The empty state stays inside the table frame.
 */
export function CarIndex({ rows }: { rows: CarRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"name" | "complaints">("name");
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = rows.filter((r) => words.every((w) => r.label.toLowerCase().includes(w)));
    return sort === "complaints" ? [...hit].sort((a, b) => b.complaints - a.complaints) : hit;
  }, [rows, q, sort]);

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
        <div role="search" className="w-full max-w-md">
          <label htmlFor="car-search" className="sr-only">
            Search cars
          </label>
          <div className="relative">
            <svg aria-hidden="true" viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-graphite">
              <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              id="car-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by make, model or year"
              className="field w-full pl-9"
              autoComplete="off"
            />
          </div>
        </div>
        <p className="tnum text-small text-graphite" aria-live="polite">
          {shown.length === rows.length ? `${rows.length} cars` : `${shown.length} of ${rows.length} cars`}
        </p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <caption className="sr-only">Cars with public NHTSA data. Select a row to open its free quick check.</caption>
          <thead>
            <tr className="border-b border-rule text-small text-graphite">
              <th scope="col" className="px-4 py-2.5 font-medium" aria-sort={sort === "name" ? "ascending" : "none"}>
                <button type="button" onClick={() => setSort("name")} className="font-medium hover:text-ink">
                  Car
                </button>
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium" aria-sort={sort === "complaints" ? "descending" : "none"}>
                <button type="button" onClick={() => setSort("complaints")} className="font-medium hover:text-ink">
                  Complaints{sort === "complaints" ? " (most first)" : ""}
                </button>
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Recalls</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Most complaints about</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Agent investigation</th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={r.key}
                onClick={() => router.push(`/check/${r.key}`)}
                className="cursor-pointer border-b border-rule transition-colors duration-100 last:border-b-0 hover:bg-chassis-tint/50"
              >
                <th scope="row" className="px-4 py-3 text-left font-medium">
                  <Link href={`/check/${r.key}`} onClick={(e) => e.stopPropagation()} className="hover:text-chassis">
                    {r.label}
                  </Link>
                </th>
                <td className="tnum px-4 py-3 text-right">{r.complaints.toLocaleString("en-US")}</td>
                <td className="tnum px-4 py-3 text-right">{r.recalls}</td>
                <td className="px-4 py-3 text-graphite">
                  {r.topPart ? (
                    <>
                      {r.topPart} <span className="tnum">({r.topPartComplaints})</span>
                    </>
                  ) : (
                    "None"
                  )}
                </td>
                <td className="px-4 py-3">
                  {r.recordedCase ? (
                    <Link href={`/case/${r.recordedCase}?play=1`} onClick={(e) => e.stopPropagation()} className="text-small font-medium text-chassis hover:underline">
                      Recorded, watch it
                    </Link>
                  ) : (
                    <span className="text-small text-graphite">Quick check only</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-small font-medium text-chassis">Check</span>
                </td>
              </tr>
            ))}
            {shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center">
                  <p>No cars match &quot;{q}&quot;.</p>
                  <button type="button" onClick={() => setQ("")} className="btn btn-quiet btn-sm mt-3">
                    Clear search
                  </button>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
