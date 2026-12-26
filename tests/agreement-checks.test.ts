// Rules that compare two places, or an instruction with its answers. Each one has wordings of its own here
// and correct drafting that looks like the problem.
import { describe, expect, it } from "vitest";
import { runRuleChecks } from "@core/checks/engine";
import { buildDocModel } from "@core/parse/structure";

const run = (rule: string, ...paragraphs: string[]) => {
  const doc = buildDocModel("t", "t.docx", "docx", paragraphs);
  doc.docType = "subscription-agreement";
  return runRuleChecks(doc).issues.filter((i) => i.ruleId === rule);
};

describe("one term, two sources", () => {
  const two = (...p: string[]) => [...run("R-TERM-SOURCE", ...p), ...run("R-TERM-DUPLICATE", ...p)]; // one of the two is kept
  const here = '1.1 "Affiliate" means any person that controls, is controlled by or is under common control with another person.';
  it("is reported when another agreement also defines the term", () => {
    expect(two(here, "4.2 The Investor is not an Affiliate (as defined in the Partnership Agreement) of the Manager.")).toHaveLength(1);
    expect(two(here, "4.2 “Affiliate” has the meaning given to it in the Operating Agreement.")).toHaveLength(1);
  });
  it("is not reported for one source, this document's own section, or a law", () => {
    expect(run("R-TERM-SOURCE", here, "4.2 The Investor is not an Affiliate (as defined in Section 1.1) of the Manager.")).toHaveLength(0);
    expect(
      run(
        "R-TERM-SOURCE",
        "2.1 Terms such as Commitment (as defined in the Partnership Agreement) keep their meaning.",
        "2.2 Each Commitment (as defined in the Partnership Agreement) is final.",
      ),
    ).toHaveLength(0);
    expect(
      run(
        "R-TERM-SOURCE",
        '1.1 "Closing" has the meaning given to it in the Partnership Agreement.',
        "4.2 At the Closing (as defined in the Partnership Agreement), the Investor pays.",
      ),
    ).toHaveLength(0);
  });
});

describe("the document's own name", () => {
  const own = "1. This Subscription Agreement is made between the Fund and the Investor. 1.1 This Subscription Agreement is binding.";
  it("is reported when a second name appears with no definition", () => {
    expect(run("R-NAME", own, "2. The Investor has read this Application Form with care.")).toHaveLength(1);
  });
  it("is not reported for a shorter form, an annex's own name or a defined one", () => {
    expect(run("R-NAME", own, "2. The Investor has read this Agreement with care.")).toHaveLength(0);
    expect(run("R-NAME", own, "ANNEX A. INVESTOR APPLICATION FORM", "Please complete this Application Form in full.")).toHaveLength(0);
    expect(
      run(
        "R-NAME",
        own,
        '2. The annexes and this Subscription Agreement (together, the "Subscription Documents") are read as one.',
        "3. The Investor signs this Subscription Documents set.",
      ),
    ).toHaveLength(0);
  });
});

describe("a range of clauses", () => {
  const list = (n: number) =>
    "abcdefghijk"
      .slice(0, n)
      .split("")
      .map((l) => `(${l}) The Investor confirms statement number ${l} of this list.`);
  it("is reported when it includes its own clause and the list goes on", () => {
    const text = list(8);
    text[5] = "(f) The Investor will tell the Fund if anything in paragraphs (a) through (f) of this Section 3 changes.";
    expect(run("R-RANGE", "3.1 Statements. The Investor confirms the following.", ...text)).toHaveLength(1);
  });
  it("is reported when another section stops before the end of the list", () => {
    expect(
      run(
        "R-RANGE",
        "3.1 Statements. The Investor confirms the following.",
        ...list(7),
        "3.2 Reliance. The Fund relies on the statements in clauses (a) to (e) of Section 3.1.",
      ),
    ).toHaveLength(1);
  });
  it("is not reported when it covers the list, or when the later clauses are of another kind", () => {
    expect(
      run(
        "R-RANGE",
        "3.1 Statements. The Investor confirms the following.",
        ...list(5),
        "3.2 Reliance. The Fund relies on the statements in clauses (a) to (e) of Section 3.1.",
      ),
    ).toHaveLength(0);
    const text = [...list(5), "(f) Nothing in this Section limits the rights of the Fund under applicable law."];
    expect(
      run(
        "R-RANGE",
        "3.1 Statements. The Investor confirms the following.",
        ...text,
        "3.2 Reliance. The Fund relies on the statements in clauses (a) to (e) of Section 3.1.",
      ),
    ).toHaveLength(0);
  });
});

describe("a reference to an annex", () => {
  const annexes = ["SCHEDULE 1. PRIVACY NOTICE", "The Fund keeps personal data.", "SCHEDULE 2. BANK DETAILS", "Bank: First Bank."];
  it("is reported when the annex is about something else and another one fits", () => {
    expect(run("R-TARGET", "2.4 Amounts are paid to the bank account set out in Schedule 1.", ...annexes)).toHaveLength(1);
  });
  it("is not reported when it is right, or when the text says nothing about the content", () => {
    expect(run("R-TARGET", "2.4 Amounts are paid to the bank account set out in Schedule 2.", ...annexes)).toHaveLength(0);
    expect(run("R-TARGET", "2.4 Schedule 1 forms part of this Agreement.", ...annexes)).toHaveLength(0);
  });
});

describe("how long a record is kept", () => {
  it("is reported when the same record has two periods from the same day", () => {
    expect(
      run(
        "R-PERIOD",
        "5.1 The Administrator shall retain copies of identity documents for five (5) years after the end of the relationship.",
        "8.3 Copies of identity documents shall be kept for seven years after the end of the relationship.",
      ),
    ).toHaveLength(1);
  });
  it("is not reported for other records or another starting point", () => {
    expect(
      run(
        "R-PERIOD",
        "5.1 The Administrator shall retain tax records for five years after the end of the relationship.",
        "8.3 Copies of identity documents shall be kept for seven years after the end of the relationship.",
      ),
    ).toHaveLength(0);
    expect(
      run(
        "R-PERIOD",
        "5.1 The Administrator shall retain copies of identity documents for five years after the end of the relationship.",
        "8.3 Copies of identity documents shall be kept for seven years after the date of the relevant payment.",
      ),
    ).toHaveLength(0);
  });
});

describe("questions as asked", () => {
  it("an instruction to tick what applies does not fit true or false answers", () => {
    const q = [
      "(1) The Investor has never been bankrupt. True ____ False ____",
      "(2) The Investor has no criminal record. True ____ False ____",
    ];
    expect(run("S-ANSWERS", "Tick all statements that apply.", ...q)).toHaveLength(1);
    expect(run("S-ANSWERS", "Answer every statement True or False.", ...q)).toHaveLength(0);
    expect(
      run("S-ANSWERS", "Tick all statements that apply.", "[ ] The Investor is a bank.", "[ ] The Investor is an insurer."),
    ).toHaveLength(0);
  });
  it("two boxes that should be opposites have to name the same things", () => {
    const ask = "Please tick one box, as appropriate:";
    const no = "[ ] The Investor is not acting for a pension plan or a charity.";
    const bad = run("S-ANSWERS", ask, no, "[ ] The Investor is acting for a pension plan.");
    expect(bad.map((i) => i.severity)).toEqual(["S1"]);
    expect(
      run("S-ANSWERS", ask, "[ ] The Investor holds either cash.", "[ ] The Investor holds neither.").some((i) => i.severity === "S1"),
    ).toBe(true);
    expect(run("S-ANSWERS", ask, no, "[ ] The Investor is acting for a pension plan or a charity.")).toHaveLength(0);
  });
  it("a list of statuses has to say what to do when none fits", () => {
    const list = ["Bank ______", "Insurance company ______", "Pension plan ______"];
    expect(run("S-ANSWERS", "By placing its initials next to a line, the Investor confirms that it is a:", ...list)).toHaveLength(1);
    expect(run("S-ANSWERS", "Initial next to the status of the Investor:", ...list)).toHaveLength(1);
    expect(run("S-ANSWERS", "Initial next to the status of the Investor, or leave blank if it has none:", ...list)).toHaveLength(0);
    expect(run("S-ANSWERS", "Initial next to the status of the Investor:", ...list, "None of the above ______")).toHaveLength(0);
  });
  it("a form to complete has to be in the file or come from somewhere", () => {
    expect(
      run("S-FORM", "5.1 The Investor shall complete and return the Beneficial Ownership Questionnaire within ten days."),
    ).toHaveLength(1);
    expect(
      run(
        "S-FORM",
        "5.1 The Investor shall complete and return the Beneficial Ownership Questionnaire, which the Manager will send on request.",
      ),
    ).toHaveLength(0);
    expect(
      run(
        "S-FORM",
        "5.1 The Investor shall complete and return the Beneficial Ownership Questionnaire within ten days.",
        "ANNEX B. BENEFICIAL OWNERSHIP QUESTIONNAIRE",
        "Name of each owner: ______",
      ),
    ).toHaveLength(0);
  });
});

describe("the accepted amount", () => {
  const take = "2.2 The General Partner may accept or reject this subscription in whole or in part.";
  const sign = (...more: string[]) => [
    "SIGNATURE PAGE",
    "Capital Commitment requested: US$ __________",
    "Signature: ____________",
    ...more,
  ];
  it("needs a place when the fund can take less", () => {
    expect(
      run("S-SIGN", take, "2.3 The General Partner notifies the Investor in writing whether it accepts the subscription.", ...sign()),
    ).toHaveLength(1);
    expect(run("S-SIGN", take, ...sign("Accepted by the General Partner for a Commitment of US$ __________"))).toHaveLength(0);
  });
});
