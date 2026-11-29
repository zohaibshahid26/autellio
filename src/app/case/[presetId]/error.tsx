"use client";

import Link from "next/link";

// Error boundary around the case workspace (DESIGN §6.11): what happened, then what to do.
export default function CaseError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-8">
      <div role="alert" className="panel max-w-xl border-l-4 border-l-graphite p-6">
        <h1 className="font-display text-h2">This case couldn&apos;t be shown</h1>
        <p className="mt-2">The page hit an unexpected problem. Reload it to play the recorded investigation again.</p>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={reset} className="btn btn-primary">
            Reload the case
          </button>
          <Link href="/" className="btn btn-quiet">
            All cases
          </Link>
        </div>
      </div>
    </main>
  );
}
