// Earlier fund answers come up only for the same fund and the same issue.
import { describe, expect, it } from "vitest";
import type { FundResponse, Review } from "@core/types";
import { buildDocModel } from "@core/parse/structure";
import { fundKeyOf } from "@core/parse/fund";
import { runRuleChecks } from "@core/checks/engine";
import { precedentsFor } from "@core/learning/precedents";
import { buildDemoRound1 } from "@server/demo";
import { analyzeSample, reviewOf } from "./helpers";

const SAMPLES = ["kestrel-bay-subscription-booklet", "kestrel-bay-subscription-booklet-v2", "lanternfield-subscription-agreement"];

function review(id: string, fund: string, clauses: string[], fileName = `${id}.docx`): Review {
  const doc = buildDocModel(id, fileName, "docx", [
    "SUBSCRIPTION AGREEMENT",
    `This Agreement is made between ${fund}, a Delaware limited partnership (the "Fund"), and the undersigned (the "Subscriber").`,
    ...clauses,
  ]);
  return reviewOf({ doc, issues: runRuleChecks(doc).issues, checkPacks: ["core"], ai: { status: "not-run" }, paths: [] }, id, fileName);
}

// Records the same answer on every finding of a review.
function answered(r: Review, outcome: FundResponse["outcome"] = "not-applicable"): Review {
  const responses = Object.fromEntries(
    r.result.issues.map((i) => [i.id, { outcome, note: "Fine as written.", at: "2026-12-01T00:00:00Z", by: "T" } as FundResponse]),
  );
  const checklist = { id: "c", number: 1, status: "answered", items: r.result.issues.map((i) => i.id), responses };
  return { ...r, checklists: [checklist as unknown as Review["checklists"][number]] };
}
const shown = (r: Review, earlier: Review[]) => {
  const pm = precedentsFor(r, [...earlier, r]);
  return r.result.issues.filter((i) => pm[i.id]).map((i) => i.title);
};

describe("fund name", () => {
  it.each(SAMPLES.flatMap((s) => [`${s}.docx`, `${s}.pdf`]))("is read from %s", async (name) => {
    const expected = name.startsWith("kestrel") ? "kestrel bay infrastructure fund i lp" : "lanternfield growth partners ii lp";
    expect(fundKeyOf((await analyzeSample(name)).doc)).toBe(expected);
  });
  const key = (...paragraphs: string[]) => fundKeyOf(buildDocModel("t", "t.docx", "docx", paragraphs));
  it("reads the usual ways a document names its fund, and nothing when it does not", () => {
    expect(key('between Alpha GP, LLC (the "General Partner") and Beta Credit Fund II, L.P. (the “Fund”)')).toBe("beta credit fund ii lp");
    expect(key('Beta Credit Fund II LP, acting by its general partner Alpha GP Limited (the "Fund")')).toBe("beta credit fund ii lp");
    expect(key('1.1 "Fund" means Quiet Lake Partners, L.P.')).toBe("quiet lake partners lp");
    expect(key("SIDE LETTER", "BETA CREDIT FUND II, L.P.")).toBe("beta credit fund ii lp");
    expect(key("The Fund accepts subscriptions monthly.")).toBeNull();
  });
});

describe("earlier fund answers", () => {
  const exhibitD = ["7.4 Side letters, if any, are listed in Exhibit D."];
  const vague = "3.2 The Subscriber shall pay its share of Organizational Expenses as soon as practicable after the first closing.";

  it("Kestrel Bay's answers do not show on Lanternfield, in Word or PDF", async () => {
    const r1 = await buildDemoRound1("Tester");
    for (const name of ["lanternfield-subscription-agreement.docx", "lanternfield-subscription-agreement.pdf"]) {
      expect(precedentsFor(reviewOf(await analyzeSample(name), "l", name), [r1])).toEqual({});
    }
  });
  it("round 2 of Kestrel Bay still shows the answers, in Word and PDF", async () => {
    const r1 = await buildDemoRound1("Tester");
    for (const name of ["kestrel-bay-subscription-booklet-v2.docx", "kestrel-bay-subscription-booklet-v2.pdf"]) {
      const r2 = reviewOf(await analyzeSample(name), "r2", name);
      const pm = precedentsFor(r2, [r1, r2]);
      const outcome = (title: RegExp) => pm[r2.result.issues.find((i) => title.test(i.title))!.id]?.[0].answer.outcome;
      expect(outcome(/Management fee/)).toBe("resolved");
      expect(outcome(/General Partner/)).toBe("resolved");
      expect(outcome(/Exhibit D/)).toBe("not-applicable");
      expect(outcome(/as soon as practicable/)).toBe("not-applicable");
      expect(outcome(/Key Person/)).toBe("not-applicable");
      // The lower-case term is in a clause the fund was not asked about: similar, not "said resolved".
      const newPlace = (title: RegExp) => pm[r2.result.issues.find((i) => title.test(i.title))!.id][0].newPlace;
      expect(newPlace(/General Partner/)).toBe(true);
      for (const same of [/Management fee/, /Exhibit D/, /as soon as practicable/, /Key Person/]) expect(newPlace(same)).toBe(false);
    }
  });
  it("the same finding in another fund's document gets nothing, even with the same file name", () => {
    const first = answered(review("a", "Beta Credit Fund I, L.P.", exhibitD, "subscription.docx"));
    expect(shown(review("b", "Beta Credit Fund II, L.P.", exhibitD, "subscription.docx"), [first])).toEqual([]);
  });
  it("the same fund is recognised when the file has another name", () => {
    const first = answered(review("a", "Beta Credit Fund I, L.P.", exhibitD, "subscription.docx"));
    expect(shown(review("b", "BETA CREDIT FUND I LP", exhibitD, "final for signature.docx"), [first])).toContain(
      "Exhibit D is referenced but not attached",
    );
  });
  it("an answer about one attachment does not show on another", () => {
    const first = answered(review("a", "Beta Credit Fund I, L.P.", exhibitD));
    const next = review("b", "Beta Credit Fund I, L.P.", ["7.4 Side letters, if any, are listed in Annex C."]);
    expect(next.result.issues.some((i) => /Annex C/.test(i.title))).toBe(true);
    expect(shown(next, [first]).filter((t) => /Annex C/.test(t))).toEqual([]);
  });
  it("an answer about vague wording stays with its clause", () => {
    const first = answered(review("a", "Beta Credit Fund I, L.P.", [vague]));
    const other = "5.1 The Subscriber shall pay any withholding tax due on its interest as soon as practicable following a tax demand.";
    const next = review("b", "Beta Credit Fund I, L.P.", [vague, other]);
    const pm = precedentsFor(next, [first, next]);
    const found = next.result.issues.filter((i) => i.ruleId === "R-VAGUE");
    expect(found).toHaveLength(2);
    expect(found.map((i) => Boolean(pm[i.id]))).toEqual([true, false]);
  });
  it("a wording error left in its clause is the same error, not a similar one", () => {
    const clause = "4.2 The Subscriber has commited to pay each Drawdown within ten Business Days of the notice.";
    const first = answered(review("a", "Beta Credit Fund I, L.P.", [clause]), "resolved");
    const next = review("b", "Beta Credit Fund I, L.P.", [clause]);
    const typo = next.result.issues.find((i) => i.ruleId === "R-SPELL")!;
    expect(precedentsFor(next, [first, next])[typo.id][0].newPlace).toBe(false);
  });
  it("a document that does not name its fund gets nothing", () => {
    const first = answered(review("a", "the parties", exhibitD, "x.docx"));
    expect(shown(review("b", "the parties", exhibitD, "x.docx"), [first])).toEqual([]);
  });
});
