import { Suspense } from "react";
import { LiveQuickCheck } from "@/components/LiveQuickCheck";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Quick check — Autellio.ai" };

/**
 * The quick check of any searched car (?year=&make=&model=). The page shell is prerendered; the car is
 * read in the browser and checked by /api/quick-check, which fetches NHTSA data on demand.
 */
export default function CarPage() {
  return (
    <>
      <SiteHeader />
      <Suspense fallback={<div className="mx-auto max-w-[1280px] px-4 py-10 text-graphite sm:px-8">Loading the car…</div>}>
        <LiveQuickCheck />
      </Suspense>
      <SiteFooter dataSnapshotDate="fetched live from NHTSA for searched cars" />
    </>
  );
}
