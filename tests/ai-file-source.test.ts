// The findings-file AI source (AI_PROVIDER=file): runs the AI layer without a key, goes through the
// same safeguards as a model, and is always labelled as not a live model.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aiProvider, isAiConfigured, isAiSimulated, runAiChecks } from "@server/ai";
import { analyze } from "@server/analyze";
import { ActionError, applyAction } from "@core/review/workflow";
import { analyzeSample, reviewOf, sample } from "./helpers";

const saved = { provider: process.env.AI_PROVIDER, file: process.env.AI_FINDINGS_FILE };
const tmp = mkdtempSync(path.join(tmpdir(), "ai-findings-"));
const writeFindings = (content: unknown) => {
  const f = path.join(tmp, `f-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(f, typeof content === "string" ? content : JSON.stringify(content));
  return f;
};

beforeEach(() => {
  process.env.AI_PROVIDER = "file";
  delete process.env.AI_FINDINGS_FILE;
});
afterEach(() => {
  for (const [k, v] of [
    ["AI_PROVIDER", saved.provider],
    ["AI_FINDINGS_FILE", saved.file],
  ] as const)
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
});

describe("AI findings file", () => {
  it("is switched on by one setting and says it is not a live model", () => {
    expect(aiProvider().id).toBe("file");
    expect(isAiConfigured()).toBe(true); // the default file ships in samples/demo
    expect(isAiSimulated()).toBe(true);
    expect(aiProvider().label).toMatch(/not a live model/);
    expect(aiProvider().model).toMatch(/findings file ai-findings\.json/);
  });

  it("adds the file's findings for a sample, through the normal pipeline", async () => {
    const r = await analyze(sample("lanternfield-subscription-agreement.docx"), "lanternfield-subscription-agreement.docx", "docx", {
      ai: true,
    });
    expect(r.ai.status).toBe("ok");
    expect(r.ai.source).toBe("file");
    expect(r.ai.message).toMatch(/not from a live model/);
    const ai = r.issues.filter((i) => i.layer === "ai");
    expect(ai.length).toBe(r.ai.kept);
    expect(ai.some((i) => /consent to a Transfer/.test(i.title))).toBe(true);
  });

  it("shows the needs-human-review safeguard with the planted finding in the demo file", async () => {
    const r = await analyze(sample("lanternfield-subscription-agreement.docx"), "lanternfield-subscription-agreement.docx", "docx", {
      ai: true,
    });
    const ai = r.issues.filter((i) => i.layer === "ai");
    const flagged = ai.filter((i) => i.needsReview);
    // Exactly one finding in the shipped file quotes words that are not in the document, on purpose.
    expect(flagged.map((i) => i.title)).toEqual(["Drawdown due date may be counted in calendar days"]);
    expect(flagged[0].evidence[0].found).toBe(false);
    expect(r.ai.needsReview).toBe(1);
    expect(r.ai.message).toMatch(/needs human review/);
    const review = reviewOf(r);
    expect(() => applyAction(review, "Tester", { type: "add-to-checklist", issueIds: [flagged[0].id] })).toThrow(ActionError);
    // Every other finding in the file quotes the document exactly.
    expect(ai.filter((i) => !i.needsReview).every((i) => i.evidence.every((e) => e.found !== false))).toBe(true);
  });

  it("uses the same entry for the PDF copy of a sample", async () => {
    const r = await analyze(sample("kestrel-bay-subscription-booklet.pdf"), "kestrel-bay-subscription-booklet.pdf", "pdf", { ai: true });
    expect(r.ai.status).toBe("ok");
    expect(r.ai.proposed).toBe(3);
  });

  it("adds nothing, and says so, for a document the file does not cover", async () => {
    const r = await analyze(sample("kestrel-bay-subscription-booklet-v2.docx"), "kestrel-bay-subscription-booklet-v2.docx", "docx", {
      ai: true,
    });
    expect(r.ai.status).toBe("ok");
    expect(r.ai.kept).toBe(0);
    expect(r.ai.message).toMatch(/no entry for kestrel-bay-subscription-booklet-v2\.docx/);
  });

  it("keeps the safeguards: an invented quote needs human review, a repeat of a rule finding is merged", async () => {
    const res = await analyzeSample("lanternfield-subscription-agreement.docx");
    const doc = res.doc;
    const ruleConflict = res.issues.find((i) => i.category === "inconsistency")!;
    const base = { basis: "B", severity: "S1", explanation: "x", suggestion: "Ask.", counsel_question: "Which?", confidence: 0.8 };
    process.env.AI_FINDINGS_FILE = writeFindings({
      [doc.name]: [
        {
          ...base,
          category: "inconsistency",
          title: "Invented clause",
          evidence: [{ paragraph: 3, quote: "the General Partner may sell the house" }],
        },
        {
          ...base,
          category: "inconsistency",
          title: "Repeats a rule finding",
          evidence: [{ paragraph: ruleConflict.evidence[0].paraIdx, quote: ruleConflict.evidence[0].quote }],
        },
      ],
    });
    const { issues, info } = await runAiChecks(doc, res.issues);
    expect(info.proposed).toBe(2);
    expect(issues.map((i) => i.title)).toEqual(["Invented clause"]);
    expect(issues[0].needsReview).toBe(true);
    expect(info.needsReview).toBe(1);
    const review = reviewOf({ ...res, issues: [...res.issues, ...issues], ai: info });
    expect(() => applyAction(review, "Tester", { type: "add-to-checklist", issueIds: [issues[0].id] })).toThrow(ActionError);
  });

  it("reports a broken file as an AI error instead of failing the review", async () => {
    const res = await analyzeSample("lanternfield-subscription-agreement.docx");
    process.env.AI_FINDINGS_FILE = writeFindings({ [res.doc.name]: [{ title: "no other fields" }] });
    const bad = await runAiChecks(res.doc, res.issues);
    expect(bad.info.status).toBe("error");
    expect(bad.info.message).toMatch(/not in the AI output format/);
    process.env.AI_FINDINGS_FILE = writeFindings("{ not json");
    expect((await runAiChecks(res.doc, res.issues)).info.message).toMatch(/not valid JSON/);
  });

  it("is off, with a clear message, when the file is missing", async () => {
    process.env.AI_FINDINGS_FILE = path.join(tmp, "missing.json");
    expect(isAiConfigured()).toBe(false);
    const res = await analyzeSample("lanternfield-subscription-agreement.docx");
    const r = await runAiChecks(res.doc, res.issues);
    expect(r.info.status).toBe("skipped-no-key");
    expect(r.info.message).toMatch(/findings file was not found/);
  });

  it("leaves the default provider unchanged", () => {
    delete process.env.AI_PROVIDER;
    expect(aiProvider().id).toBe("openai");
    expect(isAiSimulated()).toBe(false);
  });
});
