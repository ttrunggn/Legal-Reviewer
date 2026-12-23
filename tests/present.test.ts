// What the screens say about a finding or a document: the next step, titles, and quotes in context.
import { describe, expect, it } from "vitest";
import { excerpt, leadText, nextStep, readableName } from "@core/review/present";
import { applyAction, fundAction, summarize } from "@core/review/workflow";
import { newReview } from "@core/review/migrate";
import { analyzeSample } from "./helpers";

const fresh = async () => newReview(await analyzeSample("lanternfield-subscription-agreement.docx"), "lanternfield.docx", "Tester", "test");

describe("summary and next step", () => {
  it("follows a document from the first decision to ready", async () => {
    let r = await fresh();
    let s = summarize(r);
    expect(s.title).toBe("Lanternfield Growth Partners II");
    expect(s.blockers).toHaveLength(s.counts.S1);
    expect(s.checklist).toBeNull();
    expect(nextStep(s)).toEqual({ label: `Decide ${s.counts.total} findings`, tab: "findings" });

    const [first, ...rest] = r.result.issues.map((i) => i.id);
    r = applyAction(r, "Tester", { type: "dismiss", issueId: first, note: "Intended." }).review;
    r = applyAction(r, "Tester", { type: "add-to-checklist", issueIds: rest }).review;
    expect(nextStep(summarize(r))).toEqual({ label: "Approve checklist C-1", tab: "checklist" });
    const id = r.checklists[0].id;
    r = applyAction(r, "Tester", { type: "approve-checklist", checklistId: id }).review;
    expect(nextStep(summarize(r)).label).toBe("Send checklist C-1");
    r = applyAction(r, "Tester", { type: "mark-sent", checklistId: id }).review;
    s = summarize(r);
    expect(nextStep(s).label).toBe("Record the fund's answers");
    expect(s.counts.undecided).toBe(0);
    expect(s.blockers.filter((b) => b === "sent-to-fund")).toHaveLength(s.counts.S1 - 1);
    for (const issueId of rest)
      r = applyAction(r, "Tester", { type: "record-response", checklistId: id, issueId, outcome: "resolved", note: "Fixed." }).review;
    s = summarize(r);
    expect(s.readiness).toBe("ready");
    expect(s.checklist).toMatchObject({ status: "answered", answered: rest.length, total: rest.length });
    expect(nextStep(s)).toEqual({ label: "Open the record", tab: "findings" });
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
