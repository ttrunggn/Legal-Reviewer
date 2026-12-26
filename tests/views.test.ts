// The two views of a contract: every problem has the same number and the same places in both.
import { describe, expect, it } from "vitest";
import { legalList, weigh } from "@core/review/legal";
import { newReview } from "@core/review/migrate";
import { level, pieces, placed, whyOf } from "@core/review/places";
import { applyAction } from "@core/review/workflow";
import type { Issue, Review } from "@core/types";
import { analyzeSample } from "./helpers";

const fresh = async (name: string) => newReview(await analyzeSample(name), name, "Tester", "test");
const words = (r: Review, title: RegExp) => {
  const p = placed(r).find((x) => title.test(x.issue.title))!;
  const paras = r.result.doc.paragraphs;
  return p.places.map((x) => (x.kind === "words" ? paras[x.para].text.slice(x.from, x.to) : `after: ${paras[x.para].text.slice(0, 40)}`));
};

describe("where a problem stands in the contract", () => {
  it("counts from the top, and leaves no problem out", async () => {
    const r = await fresh("lanternfield-subscription-agreement.docx");
    const list = placed(r);
    expect(list.map((p) => p.issue.id).sort()).toEqual(r.result.issues.map((i) => i.id).sort());
    expect(list.map((p) => p.n)).toEqual(list.map((_, k) => k + 1));
    const weights = weigh(legalList(r));
    expect(list.every((p) => weights.has(p.issue.id))).toBe(true);
    const first = list.map((p) => Math.min(...p.places.map((x) => x.para)));
    expect([...first].sort((a, b) => a - b)).toEqual(first);
  });
  it("marks only the values that disagree", async () => {
    const r = await fresh("lanternfield-subscription-agreement.docx");
    expect(words(r, /^Minimum commitment/)).toEqual(["$1,000,000", "$500,000"]);
    expect(words(r, /^Governing law/)).toEqual(["Delaware", "Cayman Islands"]);
    const law = r.result.issues.find((i) => i.title.startsWith("Governing law"))!;
    expect(whyOf(law)).toBe("Section 9.1 says Delaware, and Annex A / Part E says Cayman Islands. Only one can go into the online form.");
  });
  it("puts what is missing where it belongs", async () => {
    const r = await fresh("lanternfield-subscription-agreement.docx");
    const last = r.result.doc.paragraphs.at(-1)!.text.slice(0, 40);
    expect(words(r, /^Annex C/)).toEqual(["Annex C", `after: ${last}`]); // Annex B is the last one in the file
    expect(words(r, /^"Capital Account"/)[1]).toMatch(/^after: "Business Day" means/); // by the alphabet
    expect(words(r, /^Numbering skips/)[1]).toMatch(/^after: 5\.2 /);
    const k = await fresh("kestrel-bay-subscription-booklet.docx");
    expect(words(k, /^No AML\/KYC document list for "Trust"/)[1]).toMatch(/^after: Individuals: passport/);
  });
  it("gives no place to words that are not in the contract, or that say nothing about the problem", async () => {
    const r = await fresh("lanternfield-subscription-agreement.docx");
    const base = r.result.issues[0];
    const made = (x: Partial<Issue>): Issue => ({ ...base, ...x });
    r.result.issues = [
      made({
        id: "ai",
        layer: "ai",
        ruleId: "AI",
        needsReview: true,
        evidence: [{ paraIdx: 33, sectionId: "3.1", quote: "never said", found: false }],
      }),
      made({
        id: "tax",
        ruleId: "S-PACKAGE",
        title: "Tax form not found in the package",
        evidence: [{ paraIdx: 0, sectionId: null, quote: "SUB" }],
      }),
      made({
        id: "scan",
        ruleId: "R-CUT",
        title: "Page 3 is a picture: the app could not read it",
        evidence: [{ paraIdx: 0, sectionId: null, quote: "SUB" }],
      }),
    ];
    const [a, b, c] = ["ai", "tax", "scan"].map((id) => placed(r).find((p) => p.issue.id === id)!);
    expect(a).toMatchObject({ places: [], claimed: 33, invented: ["never said"] });
    expect(b.places).toMatchObject([{ kind: "missing", para: r.result.doc.paragraphs.length - 1 }]);
    expect(c).toMatchObject({ places: [], invented: [] });
  });
  it("keeps an invented quote on the list after somebody closes it", async () => {
    let r = await fresh("lanternfield-subscription-agreement.docx");
    const base = r.result.issues[0];
    r.result.issues = [{ ...base, id: "ai", layer: "ai", ruleId: "AI", needsReview: true, severity: "S3" }];
    expect(legalList(r).unproven).toHaveLength(1);
    r = applyAction(r, "Dana", { type: "dismiss", issueId: "ai", note: "Not in Section 3.1." }).review;
    expect(legalList(r).unproven).toHaveLength(1);
  });
  it("cuts a sentence so that marks inside marks all show", () => {
    const at = { label: "1", place: 0 };
    const out = pieces("abcdef", [
      { ...at, id: "long", from: 0, to: 5 },
      { ...at, id: "short", from: 2, to: 4 },
    ]);
    expect(out.map((x) => [x.text, x.marks.map((m) => m.id), x.ends.map((m) => m.id)])).toEqual([
      ["ab", ["long"], []],
      ["cd", ["short", "long"], ["short"]],
      ["e", ["long"], ["long"]],
      ["f", [], []],
    ]);
  });
  it("keeps the open note level with its words, and no two notes on top of each other", () => {
    const words = [100, 110, 120, 400];
    const heights = [50, 50, 50, 50];
    expect(level(words, heights, -1)).toEqual([100, 158, 216, 400]);
    expect(level(words, heights, 2)).toEqual([4, 62, 120, 400]);
    expect(level(words, [50, 50, 300, 50], 2)).toEqual([4, 62, 120, 428]);
    expect(level([10, 20, 30], [50, 50, 50], 2)).toEqual([0, 58, 116]); // no room above
  });
});
