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

/** The case docket (DESIGN §6.1): a table, not a card grid. Each row starts its recorded run on open. */
export function PresetTable({ rows }: { rows: PresetRow[] }) {
  return (
    <div className="relative overflow-x-auto rounded-[10px] border border-rule bg-sheet">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <caption className="sr-only">Recorded investigations you can open</caption>
        <thead>
          <tr className="border-b border-rule text-small text-graphite">
            <th scope="col" className="px-5 py-3 font-medium">Car and question</th>
            <th scope="col" className="px-5 py-3 font-medium">Part</th>
            <th scope="col" className="px-5 py-3 text-right font-medium">Complaints</th>
            <th scope="col" className="px-5 py-3 text-right font-medium">Recalls</th>
            <th scope="col" className="px-5 py-3 font-medium">Verdict</th>
            <th scope="col" className="px-5 py-3"><span className="sr-only">Watch</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-rule transition-colors duration-100 last:border-b-0 hover:bg-chassis-tint/60">
              <th scope="row" className="px-5 py-4 text-left font-normal">
                <span className="block text-h3 font-medium">
                  {r.vehicle}
                  {r.control ? <span className="ml-3 align-middle text-small font-normal text-graphite">Control</span> : null}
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
                  href={`/case/${r.id}?play=1`}
                  className="btn btn-secondary"
                  aria-label={`Watch the investigation: ${r.vehicle}, ${r.component.toLowerCase()}`}
                >
                  Watch it
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
