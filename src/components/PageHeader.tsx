import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The header band of an app page (DESIGN §6.22): a way back, the page title, one sentence on what the
 * page is for, and optional actions. White strip with a hairline, so app pages read as one family.
 */
export function PageHeader({ back, title, description, actions }: { back?: { href: string; label: string }; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="border-b border-rule bg-sheet">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-end justify-between gap-6 px-4 pb-8 pt-6 sm:px-8">
        <div className="min-w-0">
          {back ? (
            <Link href={back.href} className="text-small text-chassis underline-offset-2 hover:underline">
              {back.label}
            </Link>
          ) : null}
          <h1 className="mt-2 font-display text-h1 tracking-[-0.01em] sm:text-[2.5rem] sm:leading-[2.75rem]">{title}</h1>
          {description ? <p className="prose-measure mt-2 text-h3 font-normal text-graphite">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
    </div>
  );
}
