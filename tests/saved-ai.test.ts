// The samples open with a saved AI result. It goes through the same safeguards as a live answer.
import { describe, expect, it } from "vitest";
import type { RawAiIssue } from "@core/checks/ai-layer";
import { postProcessAiIssues } from "@core/checks/ai-layer";
import { ActionError, applyAction } from "@core/review/workflow";
import { SAMPLES } from "@server/samples";
import { analyze } from "@server/analyze";
import { analyzeSample, reviewOf, sample } from "./helpers";

const open = (name: string) => analyze(sample(name), name, name.endsWith(".pdf") ? "pdf" : "docx", { ai: "saved" });

describe("the saved AI results", () => {
  it.each(SAMPLES.flatMap((s) => [`${s.name}.docx`, `${s.name}.pdf`]))(
    "are there for %s, with quotes that stand in the text",
    async (name) => {
      const r = await open(name);
      expect(r.ai).toMatchObject({ status: "ok", source: "file" });
      expect(r.ai.model).toBeUndefined();
      expect(r.readings!.length).toBeGreaterThan(20);
      // One problem quotes words that are not in the contract, on purpose.
      const invented = r.issues.filter((i) => i.needsReview).map((i) => i.title);
      expect(invented).toEqual(
        name.startsWith("lanternfield-subscription-agreement.") ? ["Drawdown due date may be counted in calendar days"] : [],
      );
    },
  );
  it("keep that one problem from the fund until a person has checked it", async () => {
    const r = await open("lanternfield-subscription-agreement.docx");
    const [flagged] = r.issues.filter((i) => i.needsReview);
    expect(flagged.evidence[0].found).toBe(false);
    expect(() => applyAction(reviewOf(r), "Tester", { type: "add-to-checklist", issueIds: [flagged.id] })).toThrow(ActionError);
  });
});

it("an invented quote is marked, and a repeat of a problem the rules found is left out", async () => {
  const { doc, issues } = await analyzeSample("lanternfield-subscription-agreement.docx");
  const known = issues.find((i) => i.category === "inconsistency")!;
  const base = {
    item: "E1",
    basis: "B",
    severity: "S1",
    explanation: "x",
    suggestion: "Ask.",
    counsel_question: "Which?",
    confidence: 0.8,
  };
  const raw = [
    {
      ...base,
      category: "inconsistency",
      title: "Invented",
      evidence: [{ paragraph: 3, quote: "the General Partner may sell the house" }],
    },
    {
      ...base,
      category: "inconsistency",
      title: "Repeat",
      evidence: [{ paragraph: known.evidence[0].paraIdx, quote: known.evidence[0].quote }],
    },
  ] as RawAiIssue[];
  const out = postProcessAiIssues(doc, raw, issues);
  expect(out.issues.map((i) => [i.title, i.needsReview])).toEqual([["Invented", true]]);
});
