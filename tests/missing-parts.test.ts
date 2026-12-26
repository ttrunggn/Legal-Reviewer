// A package that lacks several parts has several problems. They quote the same first line, because a missing
// part has no words of its own, and used to be merged into one (found on Dec 23, 2026).
import { describe, expect, it } from "vitest";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks } from "@core/checks/engine";

const BARE = [
  "SUBSCRIPTION AGREEMENT",
  "1.1 The Investor hereby subscribes for an interest in the Fund.",
  "1.2 This Agreement is governed by the laws of the State of Delaware.",
];

describe("missing parts of a package", () => {
  it("are reported one by one", () => {
    const found = runRuleChecks(buildDocModel("t", "t.docx", "docx", BARE)).issues.filter((i) => i.ruleId === "S-PACKAGE");
    expect(found.map((i) => i.title.replace(/ not found.*/, "")).sort()).toEqual([
      "AML/KYC requirements",
      "Investor eligibility representations",
      "Investor questionnaire",
      "Signature page",
      "Tax form (IRS Form W-9 / W-8)",
    ]);
    expect(new Set(found.map((i) => i.id)).size).toBe(5); // each one can be decided on its own
  });
});
