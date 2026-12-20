// Detection quality must not drop below the agreed floor on the dev sample (rule layer).
import { describe, expect, it } from "vitest";
import { evaluateAll } from "@server/eval/run";

describe("detection quality floor", () => {
  it("dev sample: rule-layer recall and precision at least 90%", async () => {
    const results = await evaluateAll({ ai: false, formats: ["docx", "pdf"] });
    for (const r of results.filter((x) => x.set === "dev")) {
      const s = r.score;
      expect(s.byLayer.rule.found / s.byLayer.rule.total).toBeGreaterThanOrEqual(0.9);
      expect(s.precision).toBeGreaterThanOrEqual(0.9);
    }
  });
});
