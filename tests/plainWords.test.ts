// Display-time plain words for internal names (DESIGN §6.33).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTOR_NAME, plainLabel, plainReason, producedByLabel } from "@/lib/client/plainWords";

describe("plain words", () => {
  it("calls the code hub the Orchestrator and keeps the agents' names", () => {
    expect(ACTOR_NAME.Code).toBe("Orchestrator");
    expect(ACTOR_NAME.Skeptic).toBe("Skeptic");
  });

  it("names every producer that appears in the recordings in words, never as a module name", () => {
    const dir = join(process.cwd(), "data", "replays");
    for (const f of readdirSync(dir)) {
      const r = JSON.parse(readFileSync(join(dir, f), "utf8")) as { caseFile: { ledger: { producedBy: string }[] } };
      for (const e of r.caseFile.ledger) expect(producedByLabel(e.producedBy)).not.toMatch(/defectMath|gate\.|\+/);
    }
  });

  it("says fix and NHTSA complaint instead of remedy and ODI", () => {
    expect(plainLabel("All complaints after the remedy date")).toBe("All complaints after the fix date");
    expect(plainLabel("Complaints continue after remedy (22V859000)")).toBe("Complaints continue after fix (22V859000)");
    expect(plainLabel("Owner's words (verified quote), ODI 11768273")).toBe("Owner's words (verified quote), NHTSA complaint 11768273");
  });

  it("explains skipped steps without engine terms", () => {
    expect(plainReason("Skipped: token limit reached")).toBe("Skipped: this run's AI budget was used up");
    expect(plainReason("Skipped: call limit reached")).toBe("Skipped: this run's limit on AI calls was reached");
    expect(plainReason("Token limit reached before the brief")).toBe("This run's AI budget ran out before the findings");
  });
});
