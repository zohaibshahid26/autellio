import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-[1280px] px-8 py-16">
        <h1 className="font-display text-h1">There&apos;s no case at this address</h1>
        <p className="mt-2 text-graphite">Open one of the recorded investigations instead.</p>
        <Link href="/" className="mt-6 inline-block rounded-[6px] bg-chassis px-4 py-2 text-small font-medium text-white">
          See all cases
        </Link>
      </main>
    </>
  );
}
