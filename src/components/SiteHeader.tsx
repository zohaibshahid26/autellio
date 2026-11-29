import Link from "next/link";
import { NHTSA_TITLE } from "./Term";

export function SiteHeader() {
  return (
    <header className="border-b border-rule bg-sheet">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-4 sm:px-8">
        <Link href="/" className="inline-flex items-center gap-2 font-display text-h3 tracking-[-0.01em] text-ink" aria-label="Autellio.ai, home">
          {/* Wordmark glyph: the hang tag with its punched eyelet, the product's one bold object. */}
          <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true" className="shrink-0">
            <path d="M6 0.5H20.5a1 1 0 0 1 1 1V12.5a1 1 0 0 1-1 1H6L0.5 7Z" fill="var(--color-telltale-amber)" stroke="var(--color-ink)" strokeWidth="1" />
            <circle cx="6.5" cy="7" r="1.8" fill="var(--color-sheet)" stroke="var(--color-ink)" strokeWidth="1" />
          </svg>
          <span>
            Autellio<span className="text-chassis">.ai</span>
          </span>
        </Link>
        <nav className="flex items-center gap-4 text-small text-graphite sm:gap-6">
          <Link href="/#cases" className="hover:text-ink">
            Cases
          </Link>
          <Link href="/#how-it-works" className="hidden hover:text-ink sm:inline">
            How it works
          </Link>
          <a href="https://www.nhtsa.gov/recalls" title={NHTSA_TITLE} className="hidden hover:text-ink md:inline" rel="noreferrer" target="_blank">
            NHTSA recalls
          </a>
          <Link
            href="/check"
            className="btn btn-primary btn-sm"
          >
            Check any car
          </Link>
        </nav>
      </div>
    </header>
  );
}
