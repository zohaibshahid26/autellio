"use client";

import { useId, useState, type ReactNode } from "react";
import { GLOSSARY, type GlossaryTerm } from "@/lib/client/plainAnswers";

/**
 * A word with a short plain-English definition (DESIGN §6.17). Opens on hover, focus or tap; Esc or
 * moving away closes it. The definition is also the button's accessible description.
 */
export function Term({ term, children }: { term: GlossaryTerm; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="underline decoration-[color-mix(in_srgb,currentColor_55%,transparent)] decoration-dotted underline-offset-4 hover:decoration-current"
      >
        {children}
      </button>
      <span
        id={id}
        role="tooltip"
        className={`hairline-shadow absolute left-0 top-full z-30 mt-1.5 w-[min(18rem,80vw)] rounded-[10px] border border-rule bg-sheet p-3 text-left text-small font-normal text-ink ${
          open ? "block" : "hidden"
        }`}
      >
        {GLOSSARY[term]}
      </span>
    </span>
  );
}
