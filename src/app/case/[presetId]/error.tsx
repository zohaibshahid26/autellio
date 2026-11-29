"use client";

import Link from "next/link";

// Error boundary around the case workspace (DESIGN §6.11): what happened, then what to do.
export default function CaseError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-8 py-16">
      <div role="alert" className="max-w-xl rounded-[4px] border border-l-4 border-rule border-l-graphite bg-sheet p-6">
        <h1 className="font-display text-h2">This case couldn&apos;t be shown</h1>
        <p className="mt-2">The page hit an unexpected problem. Reload it to play the recorded investigation again.</p>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={reset} className="rounded-[6px] bg-chassis px-4 py-2 text-small font-medium text-white">
            Reload the case
          </button>
          <Link href="/" className="rounded-[6px] border border-rule px-4 py-2 text-small">
            All cases
          </Link>
        </div>
      </div>
    </main>
  );
}
