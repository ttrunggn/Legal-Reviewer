// The AI safeguards, tested without calling any API.
import { describe, expect, it } from "vitest";
import { postProcessAiIssues, type RawAiIssue } from "@core/checks/ai-layer";
import { ActionError, applyAction } from "@core/review/workflow";
import { analyzeSample, reviewOf } from "./helpers";

describe("AI layer safeguards", async () => {
  const { doc, issues } = await analyzeSample("lanternfield-subscription-agreement.docx");
  // Two clauses the rules say nothing about.
  const quiet = doc.paragraphs.filter(
    (p) => p.text.split(" ").length > 14 && !issues.some((i) => i.evidence.some((e) => e.paraIdx === p.idx)),
  );
  const [clauseA, clauseB] = [quiet[0], quiet.at(-1)!];
  const base = { basis: "B" as const, severity: "S1" as const, suggestion: "Ask.", counsel_question: "Which applies?", confidence: 0.8 };
  const ruleConflict = issues.find((i) => i.category === "inconsistency")!;
  const raw: RawAiIssue[] = [
    {
      ...base,
      category: "inconsistency",
      title: "Real conflict",
      explanation: "x",
      evidence: [
        { paragraph: clauseA.idx, quote: clauseA.text.split(" ").slice(2, 10).join(" ") },
        { paragraph: clauseB.idx, quote: clauseB.text.split(" ").slice(2, 10).join(" ") },
      ],
    },
    {
      ...base,
      category: "inconsistency",
      title: "Invented clause",
      explanation: "x",
      evidence: [{ paragraph: clauseA.idx, quote: "the General Partner may sell the Subscriber's house" }],
    },
    {
      ...base,
      category: "inconsistency",
      title: "Repeats a rule finding",
      explanation: "x",
      evidence: [{ paragraph: ruleConflict.evidence[0].paraIdx, quote: ruleConflict.evidence[0].quote }],
    },
  ];
  const { issues: kept, info } = postProcessAiIssues(doc, raw, issues);
  const real = kept.find((i) => i.title === "Real conflict");
  const invented = kept.find((i) => i.title === "Invented clause")!;

  it("keeps a finding whose quotes are found as a normal finding", () => {
    expect(real).toBeDefined();
    expect(real!.needsReview).toBeFalsy();
  });
  it("keeps a finding with an invented quote, marked needs human review", () => {
    expect(invented.needsReview).toBe(true);
    expect(invented.evidence[0].found).toBe(false);
    expect(info.needsReview).toBe(1);
  });
  it("merges an AI finding that repeats a rule finding", () => {
    expect(kept.some((i) => i.title === "Repeats a rule finding")).toBe(false);
  });
  it("blocks a needs-review finding from the fund checklist until a person checks it", () => {
    let review = reviewOf({ doc, issues: [...issues, ...kept], ai: info, checkPacks: [] });
    expect(() => applyAction(review, "Tester", { type: "add-to-checklist", issueIds: [invented.id] })).toThrow(ActionError);
    review = applyAction(review, "Tester", { type: "check-quote", issueId: invented.id, note: "Checked the document." }).review;
    expect(review.audit.some((e) => e.action === "quote-checked")).toBe(true);
    review = applyAction(review, "Tester", { type: "add-to-checklist", issueIds: [invented.id] }).review;
    expect(review.checklists[0].issueIds).toContain(invented.id);
  });
  it("flags the planted instruction in the sample instead of following it", () => {
    expect(issues.some((i) => i.category === "embedded-instruction")).toBe(true);
  });
});
