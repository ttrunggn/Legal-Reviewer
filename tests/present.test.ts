// What the screens say about a finding or a document: the next step, titles, and quotes in context.
import { describe, expect, it } from "vitest";
import { excerpt, leadText, nextStep, readableName, stageOf } from "@core/review/present";
import { applyAction, fundAction, summarize } from "@core/review/workflow";
import { newReview } from "@core/review/migrate";
import type { Review } from "@core/types";
import { analyzeSample, readAll } from "./helpers";

const fresh = async () => newReview(await analyzeSample("lanternfield-subscription-agreement.docx"), "lanternfield.docx", "Tester", "test");

describe("summary and next step", () => {
  it("follows a document from the first section to the corrected file", async () => {
    let r = await fresh();
    let s = summarize(r);
    expect(s.title).toBe("Lanternfield Growth Partners II");
    expect(s.checklist).toBeNull();
    expect(nextStep(s)).toEqual({ label: "Check 24 problems", tab: "main" }); // the Legal team comes first
    expect(stageOf(s)).toBe("legal");

    const [first, ...rest] = r.result.issues.map((i) => i.id);
    r = applyAction(r, "Tester", { type: "dismiss", issueId: first, note: "Intended." }).review;
    r = applyAction(r, "Tester", { type: "add-to-checklist", issueIds: rest }).review;
    r = readAll(r);
    s = summarize(r);
    expect(s.sections.left).toBe(0);
    expect(s.sections.signed).toBeGreaterThan(0);
    expect(s.sections.signed).toBeLessThan(s.sections.total); // the ones with a blocking finding are only read
    expect(nextStep(summarize(r))).toEqual({ label: "Approve the questions", tab: "main" });
    const id = r.checklists[0].id;
    r = applyAction(r, "Tester", { type: "approve-checklist", checklistId: id }).review;
    expect(nextStep(summarize(r)).label).toBe("Send the questions");
    r = applyAction(r, "Tester", { type: "mark-sent", checklistId: id }).review;
    s = summarize(r);
    expect(nextStep(s)).toEqual({ label: "See the fund's answers", tab: "main", waits: true });
    expect(stageOf(s)).toBe("fund");
    expect(s.counts.undecided).toBe(0);
    for (const issueId of rest)
      r = applyAction(r, "Tester", { type: "record-response", checklistId: id, issueId, outcome: "resolved", note: "Fixed." }).review;
    s = summarize(r);
    expect(s.readiness).toBe("to-sign");
    expect(s.correctedFile).toBe("waiting"); // every answer is in, but this file was not corrected
    expect(s.checklist).toMatchObject({ status: "answered", answered: rest.length, total: rest.length });
    expect(nextStep(s)).toEqual({ label: "See the fund's answers", tab: "main", waits: true });
  });

  it("puts an unfinished checklist before an answered one", async () => {
    let r = await fresh();
    const [a, b] = r.result.issues.map((i) => i.id);
    r = applyAction(r, "Tester", { type: "add-to-checklist", issueIds: [a] }).review;
    const id = r.checklists[0].id;
    r = applyAction(r, "Tester", { type: "approve-checklist", checklistId: id }).review;
    r = applyAction(r, "Tester", { type: "mark-sent", checklistId: id }).review;
    r = applyAction(r, "Tester", { type: "add-to-checklist", issueIds: [b] }).review;
    expect(summarize(r).checklist).toMatchObject({ number: 2, status: "draft" });
  });
});

describe("the corrected file", () => {
  const V1 = "kestrel-bay-subscription-booklet.docx";
  const V2 = "kestrel-bay-subscription-booklet-v2.docx";
  const review = async (name: string, createdAt: string) => ({
    ...newReview(await analyzeSample(name), name, "Tester", "test"),
    createdAt,
  });
  const answered = async (outcome: "resolved" | "not-applicable") => {
    let r: Review = await review(V1, "2026-12-20T00:00:00.000Z");
    const ids = r.result.issues.map((i) => i.id);
    r = applyAction(r, "Tester", { type: "add-to-checklist", issueIds: ids }).review;
    const checklistId = r.checklists[0].id;
    r = applyAction(r, "Tester", { type: "approve-checklist", checklistId }).review;
    r = applyAction(r, "Tester", { type: "mark-sent", checklistId }).review;
    for (const issueId of ids)
      r = applyAction(r, "Tester", { type: "record-response", checklistId, issueId, outcome, note: "Answer." }).review;
    return r;
  };

  it("is waited for until a newer version is reviewed", async () => {
    const r = await answered("resolved");
    expect(summarize(r, [r]).correctedFile).toBe("waiting");
    const later = "2026-12-21T00:00:00.000Z";
    expect(summarize(r, [r, await review(V2, later)]).correctedFile).toBe("received");
    // The same file reviewed again, as Word or as PDF, is not a corrected one, and neither is an older review.
    expect(summarize(r, [r, await review(V1, later)]).correctedFile).toBe("waiting");
    expect(summarize(r, [r, await review(V1.replace("docx", "pdf"), later)]).correctedFile).toBe("waiting");
    expect(summarize(r, [r, await review(V2, "2026-12-19T00:00:00.000Z")]).correctedFile).toBe("waiting");
    const other = await review("lanternfield-subscription-agreement.docx", later);
    expect(summarize(r, [r, other]).correctedFile).toBe("waiting");
  });

  it("is not needed when the fund changes nothing", async () => {
    const r = await answered("not-applicable");
    expect(summarize(r, [r])).toMatchObject({ readiness: "to-sign", correctedFile: "not-needed" });
    expect(nextStep(summarize(r)).label).toBe("Read and sign 12 sections"); // nothing is open any more
    expect(stageOf(summarize(r))).toBe("sign");
    expect(nextStep(summarize(readAll(r)))).toEqual({ label: "Check and sign the whole contract", tab: "package" });
    expect(summarize(readAll(r, true))).toMatchObject({ readiness: "ready", gate: [], packageSigned: true });
    expect(stageOf(summarize(readAll(r, true)))).toBe("form");
  });
});

describe("text shown for a finding", () => {
  it("leaves out only the sentences the question repeats", async () => {
    const r = await fresh();
    const i = r.result.issues.find((x) => x.title.startsWith("Minimum commitment differs"))!;
    expect(leadText(i, fundAction(i))).toBe("Only one can be used to configure the online form.");
    for (const x of r.result.issues) expect(leadText(x, fundAction(x)), x.title).not.toBe("");
  });

  it("shows a short quote inside its sentence", () => {
    const text = "First sentence. The Fund is a U.S. Partnership under Annex C (Wire Instructions). Last sentence.";
    expect(excerpt(text, "Annex C")).toEqual({
      before: "The Fund is a U.S. Partnership under ",
      quote: "Annex C",
      after: " (Wire Instructions).",
    });
  });

  it("shortens a very long sentence at a word, and copes with a quote that is not there", () => {
    const long = `${"alpha ".repeat(60)}TARGET${" omega".repeat(60)}`;
    const e = excerpt(long, "TARGET");
    expect(e.before.startsWith("… alpha")).toBe(true);
    expect(e.after.endsWith("omega …")).toBe(true);
    expect(e.before.length + e.after.length).toBeLessThan(270);
    expect(excerpt("Some text.", "missing")).toEqual({ before: "", quote: "missing", after: "" });
  });

  it("keeps every quote of the sample findings intact", async () => {
    const r = await fresh();
    for (const i of r.result.issues)
      for (const q of i.evidence) {
        const e = excerpt(r.result.doc.paragraphs[q.paraIdx].text, q.quote);
        expect(e.quote).toBe(q.quote);
        expect(r.result.doc.paragraphs[q.paraIdx].text).toContain(q.quote);
      }
  });

  it("makes a readable title from a file name", () => {
    expect(readableName("acme-side-letter_v2.docx")).toBe("Acme side letter v2");
  });
});
