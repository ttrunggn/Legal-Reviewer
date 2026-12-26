// The checks added on Dec 23, 2026 for the four blocking problems the rules used to miss (A3, D3, G2, H2),
// each beside texts that look alike and are fine.
import { describe, expect, it } from "vitest";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks } from "@core/checks/engine";
import { extractParagraphs } from "@core/parse/extract";

const SUBSCRIPTION = "SUBSCRIPTION AGREEMENT of the Fund. Each Investor signs below.";
const find = (rule: string, paragraphs: string[], day = "2026-12-23") => {
  const doc = buildDocModel("t", "t.docx", "docx", [SUBSCRIPTION, ...paragraphs]);
  doc.uploadedAt = `${day}T00:00:00.000Z`;
  return runRuleChecks(doc).issues.filter((i) => i.ruleId === rule);
};

describe("text missing from the file (A3)", () => {
  it("sees a clause that stops in the middle and jumps to a later item", () => {
    const [i] = find("R-CUT", [
      "(c) The Investor agrees to give any information that the General Partner needs to allow the Fund or",
      "(ii) there are substantial risks in buying Interests;",
      "(iii) the Manager receives a fee.",
    ]);
    expect(i).toMatchObject({ severity: "S1", category: "missing-text" });
    expect(i.title).toContain("(ii)");
  });
  it("leaves lists, page breaks and nested items alone", () => {
    expect(find("R-CUT", ["(a) the Investor is a person or", "(b) the Investor is a trust."])).toEqual([]);
    expect(find("R-CUT", ["The Investor is (i) a bank or", "(ii) an insurer."])).toEqual([]);
    expect(find("R-CUT", ["(h) any duty under the tax", "laws or under a side letter"])).toEqual([]);
    expect(find("R-CUT", ["(z) the Investor is not a bank and", "(aa) the Investor is not an insurer."])).toEqual([]);
  });
  it("sees a PDF page that is only a picture", async () => {
    const doc = { ...buildDocModel("t", "t.pdf", "pdf", [SUBSCRIPTION]), picturePages: [2, 5] };
    const found = runRuleChecks(doc).issues.filter((i) => i.ruleId === "R-CUT");
    expect(found.map((i) => i.title)).toEqual([
      "Page 2 is a picture: the app could not read it",
      "Page 5 is a picture: the app could not read it",
    ]);
    expect((await extractParagraphs(Buffer.from("One line of text."), "txt")).picturePages).toBeUndefined();
  });
});

describe("legal limits (D3)", () => {
  const OLD = ["(m) Qualified Client.", "(i) Its net worth exceeds $2,100,000."];
  it("knows the amount in force on the day of the review", () => {
    const [i] = find("S-LIMIT", OLD);
    expect(i).toMatchObject({ severity: "S1", title: "Qualified client net worth is $2,100,000 here, and the rule says $2,700,000" });
    expect(find("S-LIMIT", OLD, "2020-11-15")).toEqual([]); // right when the form was written
    expect(find("S-LIMIT", OLD, "2022-01-10")[0].title).toContain("$2,200,000");
  });
  it("checks assets under management and the income test too", () => {
    expect(find("S-LIMIT", ["A qualified client has at least $1,100,000 under the management of the adviser."])).toHaveLength(1);
    expect(
      find("S-LIMIT", ["A natural person with individual income in excess of $100,000 in each of the two most recent years."]),
    ).toHaveLength(1);
  });
  it("accepts current amounts, stricter ones, and tests that only sit side by side", () => {
    expect(
      find("S-LIMIT", [
        "A natural person whose individual net worth exceeds $1,000,000.",
        "A natural person with individual income in excess of $200,000, or joint income with a spouse in excess of $300,000.",
        "A qualified client has a net worth of more than $2,700,000 or at least $1,400,000 under management.",
        "A qualified purchaser owns not less than $5,000,000 in investments, or $25,000,000 for an entity.",
        "A qualified client of this fund has a net worth of more than $5,000,000.",
        "Each accredited investor has a net worth over $1,000,000. Each qualified client meets rule 205-3.",
      ]),
    ).toEqual([]);
  });
});

describe("tax forms (G2)", () => {
  const ABROAD = "Both U.S. persons and investors from outside the United States may subscribe.";
  it("sees one form asked of everybody", () => {
    const [i] = find("S-TAX", [ABROAD, "All Investors, whatever their country, send in IRS Form W-9."]);
    expect(i).toMatchObject({ severity: "S1" });
    expect(i.title).toContain("Form W-8");
    expect(find("S-TAX", ["Each U.S. person signs here.", "Every Investor shall provide Form W-8BEN-E."])[0].title).toContain(
      "need Form W-9",
    );
  });
  it("accepts a package that names both, and one that takes U.S. investors only", () => {
    expect(find("S-TAX", [ABROAD, "A U.S. person delivers Form W-9 and any other Investor an applicable Form W-8."])).toEqual([]);
    expect(find("S-TAX", ["Each Investor shall deliver Form W-9."])).toEqual([]);
  });
});

describe("places to sign (H2)", () => {
  const TOGETHER = "1.4 Spouses may invest as joint investors. Both must sign.";
  const ONE = ["SIGNATURE PAGE", "Name: ____________", "Signature: ____________"];
  it("sees joint investors with one line", () => {
    const [i] = find("S-SIGN", [TOGETHER, ...ONE]);
    expect(i).toMatchObject({ severity: "S1" });
  });
  it("sees a fund that decides and has nowhere to accept", () => {
    const REJECT = "2.1 The General Partner may accept or reject this subscription in whole or in part.";
    expect(find("S-SIGN", [REJECT, ...ONE])).toMatchObject([{ severity: "S2" }]);
    expect(find("S-SIGN", [REJECT, ...ONE, "Accepted by the General Partner: ____________"])).toEqual([]);
    expect(find("S-SIGN", [REJECT, "2.2 The Investor will be notified of acceptance in writing.", ...ONE])).toEqual([]);
  });
  it("sees a document that the signature page leaves out", () => {
    const PARTS =
      "6. The Investor Questionnaire, the AML Supplement and the Tax Residency Form, attached hereto and made a part hereof, are true.";
    const page = (list: string) => [
      "SIGNATURE PAGE",
      `Execution of this signature page constitutes execution of ${list}.`,
      "Signature: ____________",
    ];
    expect(find("S-SIGN", [PARTS, ...page("the Agreement, the Investor Questionnaire and the AML Supplement")])[0].title).toContain(
      "Tax Residency Form",
    );
    expect(
      find("S-SIGN", [PARTS, ...page("the Agreement, the Investor Questionnaire, the AML Supplement and the Tax Residency Form")]),
    ).toEqual([]);
  });
  it("accepts a second line for joint investors", () => {
    expect(find("S-SIGN", [TOGETHER, ...ONE, "Additional Investor Signature (for jointly held Interests): ____________"])).toEqual([]);
  });
});
