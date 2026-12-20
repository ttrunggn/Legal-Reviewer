// Closed loop: fund answers on round 1 come back as precedents on round 2, and as an eval.
import { describe, expect, it } from "vitest";
import { buildDemoRound1 } from "@server/demo";
import { precedentsFor, runFundEval } from "@core/learning/precedents";
import { analyzeSample, reviewOf } from "./helpers";

describe("closed loop", async () => {
  const r1 = await buildDemoRound1("Tester");
  const v2 = await analyzeSample("kestrel-bay-subscription-booklet-v2.docx");
  const r2 = reviewOf(v2, "r2", "kestrel-bay-subscription-booklet-v2.docx");
  const pm = precedentsFor(r2, [r1, r2]);

  it("builds round 1 answered, marked as demo setup", () => {
    expect(r1.checklists[0].status).toBe("answered");
    expect(r1.audit.every((e) => e.actor.endsWith("(demo setup)"))).toBe(true);
  });
  it("shows the fund's earlier answers on round 2", () => {
    const fee = v2.issues.find((i) => i.ruleId === "R-FACT" && /fee/i.test(i.title))!;
    expect(pm[fee.id]?.[0].answer.outcome).toBe("resolved");
    expect(pm[fee.id][0].sameDocument).toBe(true);
    const keyPerson = v2.issues.find((i) => /Key Person/.test(i.title))!;
    expect(pm[keyPerson.id]?.[0].answer.outcome).toBe("not-applicable");
  });
  it("never decides anything by itself", () => {
    expect(Object.keys(r2.decisions)).toHaveLength(0);
  });
  it("round 2 no longer raises what the fund fixed", () => {
    expect(v2.issues.some((i) => /Investment Period/.test(i.title) && i.category === "undefined-term")).toBe(false);
  });
  it("fund-answer eval: current checks still find every problem the fund confirmed", () => {
    const ev = runFundEval([r1, r2]);
    expect(ev.totals.answers).toBe(Object.keys(r1.checklists[0].responses).length);
    expect(ev.totals.recall).toBe(1);
  });
});
