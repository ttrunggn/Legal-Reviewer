// Unfilled blanks: caught however they are written, without flagging bracketed text that belongs there.
import { describe, expect, it } from "vitest";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks } from "@core/checks/engine";
import { analyzeSample } from "./helpers";

const flagged = (text: string) =>
  runRuleChecks(buildDocModel("t", "t.docx", "docx", [`3.4 ${text}`]))
    .issues.filter((i) => i.ruleId === "R-PLACEHOLDER")
    .map((i) => i.evidence[0].quote);

describe("unfilled placeholders", () => {
  it.each([
    "[RATE]",
    "[Rate]",
    "[percentage]",
    "[FUND NAME]",
    "[STATE OF FORMATION]",
    "[NUMBER OF DAYS]",
    "[GOVERNING LAW]",
    "[$●]",
    "[●%]",
    "[●]",
    "[INSERT DATE]",
    "[TBD]",
  ])("flags %s", (blank) => {
    expect(flagged(`Default interest accrues at ${blank} per annum.`)).toEqual([blank]);
  });

  it("counts each blank once, in the order it appears", () => {
    expect(flagged("Payable on [DATE] at [RATE] to [●].")).toEqual(["[DATE]", "[RATE]", "[●]"]);
  });

  it.each([
    "[ ] Individual [ ] Entity",
    "[X] Yes [ ] No",
    "[YES] [NO]",
    "[Signature page follows]",
    "[SIGNATURE PAGE FOLLOWS]",
    "[REMAINDER OF PAGE INTENTIONALLY LEFT BLANK]",
    "[Reserved]",
    "[RESERVED]",
    "[DRAFT]",
    "[INTENTIONALLY OMITTED]",
    "[CHECK ONE]",
    "[SCHEDULE 2]",
    "[LPA]",
    "[ERISA]",
    "[USD]",
    "[1]",
    "[the Fund]",
    "[Closing Date]",
    "[sic]",
    "[SUBSCRIBER ADDRESS]",
    "[SIGNATURE]",
  ])("leaves %s alone", (normal) => {
    expect(flagged(`The parties agree ${normal} as set out here.`)).toEqual([]);
  });

  it("samples: only the planted placeholders are flagged", async () => {
    const quotes = async (name: string) =>
      (await analyzeSample(name)).issues.filter((i) => i.ruleId === "R-PLACEHOLDER").map((i) => i.evidence[0].quote);
    expect(await quotes("kestrel-bay-subscription-booklet.docx")).toEqual(["[INSERT DATE]"]);
    expect(await quotes("kestrel-bay-subscription-booklet-v2.docx")).toEqual([]);
    expect(await quotes("lanternfield-subscription-agreement.docx")).toEqual(["[●]"]);
  });
});
