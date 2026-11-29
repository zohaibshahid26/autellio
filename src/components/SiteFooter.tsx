import Link from "next/link";
import { COPY, attributionCopy } from "@/lib/config";
import { NHTSA_TITLE, Term } from "./Term";

/**
 * Site footer on the night band (DESIGN §6.21): wordmark and main links, then the required attribution
 * and disclaimers (DATA_AND_SAFETY §4), in their exact wording.
 */
export function SiteFooter({ dataSnapshotDate }: { dataSnapshotDate: string }) {
  return (
    <footer className="mt-auto bg-night text-night-muted">
      <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-12 sm:px-8 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p className="inline-flex items-center gap-2 font-display text-h3 text-white">
            <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true" className="shrink-0">
              <path d="M6 0.5H20.5a1 1 0 0 1 1 1V12.5a1 1 0 0 1-1 1H6L0.5 7Z" fill="var(--color-telltale-amber)" stroke="white" strokeWidth="1" />
              <circle cx="6.5" cy="7" r="1.8" fill="var(--color-night)" stroke="white" strokeWidth="1" />
            </svg>
            <span>
              Autellio<span className="text-night-link">.ai</span>
            </span>
          </p>
          <p className="prose-measure mt-2 text-small">AI agents investigate public <Term term="NHTSA">NHTSA</Term> data to find out if a recall fix held. Code backs every number.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-small">
          <Link href="/check" className="text-white/90 hover:text-white">
            Check any car
          </Link>
          <Link href="/#cases" className="text-white/90 hover:text-white">
            Cases
          </Link>
          <Link href="/#how-it-works" className="text-white/90 hover:text-white">
            How it works
          </Link>
          <a href="https://www.nhtsa.gov/recalls" title={NHTSA_TITLE} target="_blank" rel="noreferrer" className="text-white/90 hover:text-white">
            NHTSA recalls
          </a>
        </nav>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto grid max-w-[1280px] gap-3 px-4 py-6 text-small sm:px-8 md:grid-cols-3 md:gap-8">
          <p>{attributionCopy(dataSnapshotDate)}</p>
          <p>{COPY.NOT_AFFILIATED}</p>
          <p>{COPY.NOT_ADVICE}</p>
        </div>
      </div>
    </footer>
  );
}
