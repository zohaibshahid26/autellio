// PLAN.md check 2.5: deterministic modules stay pure (no LLM, network, filesystem, or clock).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PURE_DIRS = ["defectMath", "ingest", "gates", "ledger"].map((d) => join(process.cwd(), "src", "lib", d));
const FORBIDDEN: [string, RegExp][] = [
  ["LLM client import", /from\s+["'][^"']*\/(?:llm|agents\/port|agents\/calls)["']/],
  ["openai import", /from\s+["']openai["']/],
  ["fetch call", /\bfetch\s*\(/],
  ["filesystem import", /from\s+["'](?:node:)?fs(?:\/promises)?["']/],
  ["Date.now", /\bDate\.now\s*\(/],
  ["argument-less new Date()", /new\s+Date\s*\(\s*\)/],
  ["Math.random", /\bMath\.random\s*\(/],
  ["process.env", /\bprocess\.env\b/],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
}

const all = PURE_DIRS.flatMap(files);

describe("purity", () => {
  it("finds the pure modules", () => {
    expect(all.length).toBeGreaterThan(10);
  });
  it.each(all.map((f) => [f.split(/[\\/]src[\\/]/)[1], f]))("%s has no impure calls", (_name, file) => {
    const src = readFileSync(file, "utf8");
    for (const [what, re] of FORBIDDEN) expect(re.test(src), `${what} in ${file}`).toBe(false);
  });
});
