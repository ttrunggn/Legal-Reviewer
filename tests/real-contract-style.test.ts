// Habits of real fund documents that the invented samples do not have. Found on Dec 23, 2026 by running the app
// on two subscription agreements from SEC filings; the texts below are written for this test.
import { describe, expect, it } from "vitest";
import { buildDocModel } from "@core/parse/structure";
import { isPageNumber, joinPdfLines } from "@core/parse/extract";
import { runRuleChecks } from "@core/checks/engine";
import { postProcessAiIssues, type RawAiIssue } from "@core/checks/ai-layer";

const model = (paragraphs: string[]) => buildDocModel("t", "t.pdf", "pdf", paragraphs);
const titles = (paragraphs: string[]) => runRuleChecks(model(paragraphs)).issues.map((i) => i.title);

const CARVE_OUT =
  "Capitalized terms not defined in this Subscription Agreement have the meanings set out in the Second Amended Limited Partnership Agreement of the Fund (the “Partnership Agreement”).";

describe("sections", () => {
  it('reads "Section 3. Title." headings', () => {
    const doc = model([
      "Section 1. Subscription. The Investor subscribes.",
      "Section 2. Closing. The closing is subject to Section 1 above.",
    ]);
    expect(doc.sections.map((s) => [s.id, s.title])).toEqual([
      ["1", "Subscription"],
      ["2", "Closing"],
    ]);
    expect(doc.crossRefs.map((r) => r.target)).toEqual(["1"]);
  });

  it("reads plain numbers as sections only when the text calls them sections", () => {
    const five = [1, 2, 3, 4, 5].map((n) => `${n}. The Investor agrees to point ${n}.`);
    expect(model(five).sections).toHaveLength(0);
    expect(model([...five, "The duties in this Section 5 continue."]).sections).toHaveLength(5);
  });

  it("reports an internal reference to a section that does not exist, but not a statute", () => {
    const found = titles([
      "Section 1. Subscription. The Investor relies on Section 9 below and on Section 3(c)(7) of the Investment Company Act.",
      "Section 2. Tax. See Treasury Regulations Section 1.7704-1(h)(1).",
    ]);
    expect(found.filter((t) => t.includes("does not exist"))).toEqual(["Section 9 does not exist"]);
  });

  it("does not take the page header of an annex for a second annex", () => {
    const doc = model([
      "ANNEX A",
      "Tax Questionnaire",
      "1. Are you a U.S. person?",
      "ANNEX A",
      "2. Are you exempt?",
      "ANNEX B",
      "Wire Form",
    ]);
    expect(doc.sections.map((s) => [s.id, s.title])).toEqual([
      ["Annex A", "Tax Questionnaire"],
      ["Annex B", "Wire Form"],
    ]);
  });
});

describe("nested clauses", () => {
  const section = (clauses: string[]) => [
    "Section 1. Representations. The Investor confirms:",
    ...clauses.map((c) => `(${c}) a statement.`),
  ];
  const numbering = (clauses: string[]) => titles(section(clauses)).filter((t) => t.startsWith("Numbering"));

  it("follows (a), (i), (A) and back, and (z), (aa)", () => {
    expect(numbering(["a", "b", "i", "ii", "iii", "A", "B", "iv", "c", "d", "e", "f", "g", "h", "i", "j"])).toEqual([]);
    expect(numbering([..."abcdefghijklmnopqrstuvwxyz", "aa", "bb", "cc", "i", "ii"])).toEqual([]);
  });

  it("still reports a gap and a repeat", () => {
    expect(numbering(["a", "b", "d"])).toEqual(["Numbering skips a number in Section 1: (b) is followed by (d)"]);
    expect(numbering(["a", "i", "ii", "iv", "b"])).toEqual(["Numbering skips a number in Section 1: (ii) is followed by (iv)"]);
    expect(numbering(["a", "b", "b"])).toEqual(["Numbering is repeated in Section 1: (b) is followed by (b)"]);
  });
});

describe("defined terms", () => {
  it("knows the other ways a term is defined", () => {
    const doc = model([
      "Those two papers are known together as the “Fund Papers”.",
      "If the Investor acts for another person (each such other person, a “Beneficial Owner”), it says so.",
      "It is not on a list (categories (A) through (C) together, a “Prohibited Investor”).",
      "A “Family Company” is an entity owned by relatives. The risks are in Section 5 (“Risk Factors”) of the Memorandum.",
      "The memorandum (as amended from time to time the “Offering Memorandum”) was read.",
    ]);
    expect(doc.definitions.map((d) => d.term)).toEqual([
      "Fund Papers",
      "Beneficial Owner",
      "Prohibited Investor",
      "Family Company",
      "Offering Memorandum",
    ]);
  });

  it("asks one question about terms that another agreement defines", () => {
    const found = titles([
      "SUBSCRIPTION AGREEMENT",
      CARVE_OUT,
      "The Investor pays each Contribution on time.",
      "The Investor bears all of the Losses and pays the Contribution.",
    ]);
    expect(found.filter((t) => t.includes("capitalized terms"))).toEqual([
      "3 capitalized terms take their meaning from the Partnership Agreement",
    ]);
    expect(found.filter((t) => t.includes("never defined"))).toEqual([]);
  });

  it("still reports a second name for a party that is defined", () => {
    const found = titles([
      CARVE_OUT.replace("of the Fund", "of the Partnership"),
      "Oak Hill Partners, L.P. (the “Partnership”) accepts the Investor.",
      "The Partnership may allow joint investments in the Fund.",
    ]);
    expect(found).toContain('"Fund" is used as a defined term but is never defined');
  });

  it("does not call titles, institutions and places undefined terms", () => {
    const found = titles([
      "(k) Full Contribution; Default. The bank is regulated by the Board of Governors of the Federal Reserve System.",
      "The plan is approved by the Secretary of Agriculture in the District of Columbia and by the Small Business Administration.",
      "INVESTOR PROFILE FORM",
      "Please return the Investor Profile Form by mail.",
    ]);
    expect(found.filter((t) => t.includes("never defined"))).toEqual([]);
  });
});

describe("problems seen in real documents", () => {
  it("finds an exhibit page that only points to an attachment", () => {
    expect(titles(["The form is in Exhibit A.", "EXHIBIT A", "Blank Signature Page", "[See attached]"])).toContain(
      "Exhibit A is only a pointer: its content is not in the file",
    );
  });

  it("finds a form that is said to be attached but is not there", () => {
    const text = "The Investor has filled in the Investor Questionnaire and the Tax Supplement attached hereto.";
    expect(titles([text, "INVESTOR QUESTIONNAIRE", "1. Are you an individual?"]).filter((t) => t.includes("said to be attached"))).toEqual([
      "Tax Supplement is said to be attached but is not in the file",
    ]);
  });

  it('finds "either" with no "or", and an (a) with no (b)', () => {
    const found = titles([
      "The assets are either proceeds of an escrow account, as defined below.",
      "The assets are either cash or securities.",
      "State whether the Investor is a partner that (a) is a church plan.",
      "The answer must be complete.",
      "The Investor is a partner that (a) is a church plan or (b) is a trust. The categories (A) through (C) apply.",
    ]);
    expect(found.filter((t) => t.startsWith('"either"'))).toHaveLength(1);
    expect(found.filter((t) => t.startsWith("(a) with no (b)"))).toHaveLength(1);
    expect(found.filter((t) => t.startsWith("(A)"))).toHaveLength(0);
  });

  it("finds the letter l typed for the digit 1, but leaves clause (l) alone", () => {
    const found = titles([
      "See Rule 2a51-1(b) and Rule 2a51-l(g).",
      "Section 203(l) and Section 203(m) of the Act apply. See Section 203(k).",
    ]);
    expect(found.filter((t) => t.startsWith("Letter l"))).toEqual(['Letter l typed for the digit 1: "2a51-l"']);
  });

  it("finds swapped and doubled small words", () => {
    const found = titles([
      "It is (i) a trust, or (ii) or a plan.",
      "It is not registered an as adviser.",
      "It is an as-of date, a to-do list or an in-kind payment.",
    ]);
    expect(found.filter((t) => /^(Repeated word|Word missing)/.test(t))).toEqual([
      'Repeated word: "or (ii) or"',
      'Word missing or swapped: "an as"',
    ]);
  });
});

describe("PDF pages", () => {
  it("drops page numbers in the styles used by law firms", () => {
    expect(["12", "Page 3 of 40", "- 7 -", "- iv -", "A - 1", "B-2"].every(isPageNumber)).toBe(true);
    expect(["Part A", "Form W-9", "(a)", "- see above -"].some(isPageNumber)).toBe(false);
  });

  it("keeps a clause number in the middle of a wrapped sentence with its sentence", () => {
    const full = "The Investor is not subject to the Bank Holding Company Act of 1956, as amended,";
    expect(joinPdfLines([full, "(iii) is not a banking entity.", "(v) A new clause starts here."])).toHaveLength(2);
  });
});

describe("AI findings beside rule findings", () => {
  const long = `The Investor shall promptly pay the costs of the Fund. ${"The parties agree to the terms set out here. ".repeat(12)}The notice is due before the date of its admission as an investor.`;
  const doc = model([long]);
  const rules = runRuleChecks(doc).issues;
  const ai = (quote: string): RawAiIssue => ({
    category: "ambiguity",
    basis: "B",
    severity: "S2",
    title: quote,
    explanation: "",
    evidence: [{ paragraph: 0, quote }],
    suggestion: "",
    counsel_question: "",
    confidence: 0.8,
  });

  it("merges a finding about the same words, and keeps one about other words in the same long paragraph", () => {
    expect(rules.some((r) => r.category === "ambiguity")).toBe(true);
    const out = postProcessAiIssues(doc, [ai("shall promptly pay the costs"), ai("before the date of its admission")], rules);
    expect(out.issues.map((i) => i.title)).toEqual(["before the date of its admission"]);
  });
});

describe("words split over two lines", () => {
  it("keeps the hyphen of a compound word and drops the one the printer added", () => {
    expect(joinPdfLines(["The Investor is not a participant-", "directed plan and makes this representa-", "tion in full."])).toEqual([
      "The Investor is not a participant-directed plan and makes this representation in full.",
    ]);
  });
});
