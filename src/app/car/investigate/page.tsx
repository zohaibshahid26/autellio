import { Suspense } from "react";
import { LiveInvestigate } from "@/components/LiveInvestigate";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = { title: "Live investigation — Autellio.ai" };

/** Live agent investigation of any searched car and part (?year=&make=&model=&part=). Prerendered shell. */
export default function CarInvestigatePage() {
  return (
    <>
      <SiteHeader />
      <Suspense fallback={<div className="mx-auto max-w-[1280px] px-4 py-10 text-graphite sm:px-8">Loading the car…</div>}>
        <LiveInvestigate />
      </Suspense>
      <SiteFooter dataSnapshotDate="fetched live from NHTSA for searched cars" />
    </>
  );
}
