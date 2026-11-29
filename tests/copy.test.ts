// Required UI copy (PLAN 5.3): the constants match DATA_AND_SAFETY.md §4 word for word,
// the footer renders them, and every constant is used by a component.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "@/components/SiteFooter";
import { COPY, attributionCopy } from "@/lib/config";

const doc = readFileSync(join(process.cwd(), "DATA_AND_SAFETY.md"), "utf8");
const docRow = (id: string) => doc.match(new RegExp("\\| `" + id + "` \\|[^|]*\\| ([^|]+) \\|"))?.[1].trim();

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith(".tsx") ? [p] : [];
  });
}
const ui = sources(join(process.cwd(), "src")).map((p) => readFileSync(p, "utf8")).join("\n");

describe("required UI copy", () => {
  it.each(Object.keys(COPY) as (keyof typeof COPY)[])("%s matches DATA_AND_SAFETY §4 and is rendered by a component", (id) => {
    expect(COPY[id]).toBe(docRow(id));
    expect(ui).toContain(`COPY.${id}`);
  });

  it("ATTRIBUTION fills the snapshot date into the documented template", () => {
    expect(docRow("ATTRIBUTION")).toBe(attributionCopy("{dataSnapshotDate}"));
  });

  it("the footer renders attribution, non-affiliation and not-advice copy exactly", () => {
    const html = renderToStaticMarkup(createElement(SiteFooter, { dataSnapshotDate: "2026-11-28" }));
    for (const s of [attributionCopy("2026-11-28"), COPY.NOT_AFFILIATED, COPY.NOT_ADVICE]) expect(html).toContain(s);
  });
});
