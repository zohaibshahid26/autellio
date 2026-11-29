import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { loadPresets, snapshotDate } from "@/lib/data/snapshots";

/** Not found: what happened, then where to go (DESIGN §6.11), inside the normal page chrome. */
export default function NotFound() {
  const first = loadPresets()[0];
  return (
    <>
      <SiteHeader />
      <PageHeader back={{ href: "/", label: "Home" }} title="There's nothing at this address" description="The link may be old or mistyped. These are good places to start." />
      <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-8">
        <div className="panel flex flex-wrap items-center justify-between gap-4 p-6">
          <p className="prose-measure">Watch a recorded investigation, or check any car we have data for.</p>
          <div className="flex flex-wrap gap-3">
            {first ? (
              <Link href={`/case/${first.id}?play=1`} className="btn btn-primary">
                Watch an investigation
              </Link>
            ) : null}
            <Link href="/check" className="btn btn-secondary">
              Check any car
            </Link>
          </div>
        </div>
      </main>
      {first ? <SiteFooter dataSnapshotDate={snapshotDate(first.vehicle)} /> : null}
    </>
  );
}
