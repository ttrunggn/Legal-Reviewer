// Investor path simulation on both samples.
import { describe, expect, it } from "vitest";
import { analyzeSample } from "./helpers";

describe("investor path simulation", () => {
  it("dev sample: flags individuals sent to the entity part, and a route to a missing part", async () => {
    const r = await analyzeSample("lanternfield-subscription-agreement.docx");
    const paths = r.paths ?? [];
    expect(paths).toHaveLength(4);
    expect(paths.filter((p) => p.investorType === "Individual").every((p) => p.steps.some((s) => s.target === "Part B" && s.problem))).toBe(
      true,
    );
    expect(paths.some((p) => p.steps.some((s) => s.target === "Part F" && !s.exists))).toBe(true);
  });
  it("gives the same paths for the PDF copy", async () => {
    const d = await analyzeSample("lanternfield-subscription-agreement.docx");
    const p = await analyzeSample("lanternfield-subscription-agreement.pdf");
    expect(p.paths!.map((x) => x.steps.map((s) => s.target).join(">"))).toEqual(
      d.paths!.map((x) => x.steps.map((s) => s.target).join(">")),
    );
  });
  it("holdout sample: flags ineligible investors told to continue, and trusts with no AML list", async () => {
    const r = await analyzeSample("kestrel-bay-subscription-booklet.docx");
    expect(r.issues.some((i) => i.ruleId === "S-PATHS" && /ineligible/i.test(i.title))).toBe(true);
    expect(r.paths!.some((p) => p.investorType === "Trust" && !p.amlListed)).toBe(true);
  });
});
