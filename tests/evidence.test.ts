// What the AI read and found fine: its quotes are checked by code, and only a proven "fine" is shown as fine.
import { describe, expect, it } from "vitest";
import { checkReadings, type RawAiReading } from "@core/checks/ai-layer";
import { GUIDES } from "@core/checks/guides.generated";
import { evidenceOf, type Evidence } from "@core/review/evidence";
import { newReview } from "@core/review/migrate";
import { ITEMS } from "@core/signoff/items";
import { readEvidence } from "@server/ai/saved";
import { analyzeSample } from "./helpers";

const NAME = "lanternfield-subscription-agreement.docx";
const base: RawAiReading = { item: "D2", subject: "Governing law", verdict: "fine", evidence: [], why: "x", assumes: "" };
const review = async (raw?: RawAiReading[], status: "ok" | "not-run" = "ok") => {
  const result = await analyzeSample(NAME);
  return newReview({ ...result, ai: { status }, ...(raw ? { readings: checkReadings(result.doc, raw) } : {}) }, NAME, "Tester", "test");
};

describe("the evidence of the AI", async () => {
  const doc = (await analyzeSample(NAME)).doc;
  const [a, b] = [doc.paragraphs[28], doc.paragraphs[66]];
  const quote = (p: { idx: number; text: string }) => ({ paragraph: p.idx, quote: p.text.split(" ").slice(2, 9).join(" ") });

  it("tells apart fine, not in the contract, not proven and not read", async () => {
    const e = evidenceOf(
      await review([
        { ...base, subject: "second", evidence: [quote(b)] },
        { ...base, subject: "first", evidence: [quote(b), quote(a)].reverse(), assumes: " The fund uses one law. " },
        { ...base, item: "G2", subject: "silent", verdict: "not-found" },
        { ...base, item: "E1", subject: "invented", evidence: [quote(a), { paragraph: 28, quote: "the Investor may cancel at any time" }] },
        { ...base, item: "E1", subject: "no words" },
        { ...base, item: "F2", subject: "wrong", verdict: "problem", evidence: [quote(a)] },
      ]),
    ) as Evidence;
    expect(e.fine.map((p) => [p.n, p.subject, p.assumes])).toEqual([
      [1, "first", "The fund uses one law."],
      [2, "second", ""],
    ]);
    expect(e.silent.map((p) => p.subject)).toEqual(["silent"]);
    expect(e.unproven.map((p) => [p.subject, p.invented])).toEqual([
      ["invented", ["the Investor may cancel at any time"]],
      ["no words", []],
    ]);
    expect(e.problems).toBe(1);
    const read = new Set(["D2", "G2", "E1", "F2"]);
    expect(e.unread).toHaveLength(ITEMS.length - read.size);
    const asked = e.unread.filter((u) => u.who.startsWith("The AI was asked"));
    expect(asked).toHaveLength(GUIDES.filter((g) => !read.has(g.item)).length);
  });
  it("never reads silence as fine", async () => {
    expect(evidenceOf(await review(undefined, "not-run"))).toMatch(/has not read this contract/);
    expect(evidenceOf(await review())).toMatch(/before the app kept its evidence/);
    expect(evidenceOf(await review([]))).toMatch(/gave no evidence/);
  });
  it("has prepared evidence for the samples with only quotes that stand in them", async () => {
    const all = await readEvidence();
    expect(Object.keys(all)).toHaveLength(4);
    for (const [name, raw] of Object.entries(all)) {
      const quotes = checkReadings((await analyzeSample(name)).doc, raw).flatMap((r) => r.quotes);
      expect(quotes.filter((q) => q.found === false)).toEqual([]);
    }
  });
});
