import Link from "next/link";
import type { Verdict } from "@/lib/config";
import { VerdictChip } from "./VerdictChip";

export interface PresetRow {
  id: string;
  vehicle: string;
  component: string;
  complaints: number;
  recalls: number;
  control: boolean;
  verdict: Verdict | null;
  objections: number;
  story: string;
}

/** The case docket (DESIGN §6.1): a table, not a card grid. */
export function PresetTable({ rows }: { rows: PresetRow[] }) {
  return (
    <div className="overflow-x-auto rounded-[4px] border border-rule bg-sheet">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <caption className="sr-only">Recorded investigations you can open</caption>
        <thead>
          <tr className="border-b border-rule text-small text-graphite">
            <th scope="col" className="px-5 py-3 font-medium">Vehicle</th>
            <th scope="col" className="px-5 py-3 font-medium">Component</th>
            <th scope="col" className="px-5 py-3 text-right font-medium">Complaints</th>
            <th scope="col" className="px-5 py-3 text-right font-medium">Recalls</th>
            <th scope="col" className="px-5 py-3 font-medium">Recorded verdict</th>
            <th scope="col" className="px-5 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-rule transition-colors duration-100 last:border-b-0 hover:bg-chassis-tint/60">
              <th scope="row" className="px-5 py-4 text-left font-normal">
                <span className="block text-h3 font-medium">
                  {r.vehicle}
                  {r.control ? <span className="ml-3 align-middle text-small font-normal text-graphite">Control case</span> : null}
                </span>
                {r.story ? <span className="mt-0.5 block text-small text-graphite">{r.story}</span> : null}
              </th>
              <td className="px-5 py-4">{r.component}</td>
              <td className="tnum px-5 py-4 text-right">{r.complaints.toLocaleString("en-US")}</td>
              <td className="tnum px-5 py-4 text-right">{r.recalls}</td>
              <td className="px-5 py-4">
                <VerdictChip level={r.verdict} />
              </td>
              <td className="px-5 py-4 text-right">
                <Link
                  href={`/case/${r.id}`}
                  className="hit-control inline-flex items-center rounded-[6px] bg-chassis px-4 py-2 text-small font-medium text-white transition-colors duration-100 hover:bg-[color-mix(in_srgb,var(--color-chassis)_88%,black)]"
                  aria-label={`Open case: ${r.vehicle}, ${r.component.toLowerCase()}`}
                >
                  Open case
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
