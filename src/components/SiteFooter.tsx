import { COPY, attributionCopy } from "@/lib/config";

/** Required attribution and disclaimers on every page (DATA_AND_SAFETY §4). Exact copy. */
export function SiteFooter({ dataSnapshotDate }: { dataSnapshotDate: string }) {
  return (
    <footer className="mt-auto border-t border-rule bg-sheet">
      <div className="mx-auto grid max-w-[1280px] gap-2 px-8 py-6 text-small text-graphite md:grid-cols-3 md:gap-8">
        <p>{attributionCopy(dataSnapshotDate)}</p>
        <p>{COPY.NOT_AFFILIATED}</p>
        <p>{COPY.NOT_ADVICE}</p>
      </div>
    </footer>
  );
}
