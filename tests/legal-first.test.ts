// The main path: the Legal team decides once, the fund answers by link, the corrected file is checked against
// the answers, and only what is still open comes back.
import { buildDemoRound1 } from "@server/demo";
import { analyze } from "@server/analyze";
import { describe, expect, it } from "vitest";
import { checkAnswers } from "@core/review/answers";
import { legalList } from "@core/review/legal";
import { newReview } from "@core/review/migrate";
import { applyAction, statusOf, summarize, type ReviewAction } from "@core/review/workflow";
import type { Review } from "@core/types";
import { answerFor, readAnswers } from "@server/demo";
import { analyzeSample, reviewOf, sample } from "./helpers";

const V1 = "lanternfield-subscription-agreement.docx";
const V2 = "lanternfield-subscription-agreement-v2.docx";
const fresh = async (name: string) => newReview(await analyzeSample(name), name, "Tester", "test");
const act = (r: Review, a: ReviewAction) => applyAction(r, "Dana (Legal)", a).review;

// Legal asks about everything that blocks the form or is worth asking, and sets the small things aside.
async function sent() {
  let r = await fresh(V1);
  for (const i of legalList(r).blocking) r = act(r, { type: "add-to-checklist", issueIds: [i.id] });
  for (const k of legalList(r).small) r = act(r, { type: "set-aside", issueIds: k.issues.map((i) => i.id), note: `Small: ${k.name}` });
  return act(r, { type: "approve-questions", issueIds: legalList(r).worth.map((i) => i.id) });
}
async function answered(
  change: (title: string) => { value?: string; note?: string; outcome?: "resolved" | "not-applicable" } = () => ({}),
) {
  let r = await sent();
  const script = await readAnswers("lanternfield-fund-answers.json");
  const c = r.checklists[0];
  for (const issueId of c.issueIds) {
    const issue = r.result.issues.find((i) => i.id === issueId)!;
    r = act(r, { type: "record-response", checklistId: c.id, issueId, ...answerFor(script, issue), ...change(issue.title) });
  }
  return r;
}

describe("the Legal team's list", () => {
  it("puts conflicts first and small things together, and leaves nothing out", async () => {
    const r = await fresh(V1);
    const l = legalList(r);
    expect(l.blocking).toHaveLength(9);
    expect(l.blocking[0].title).toMatch(/differs/);
    const all = [...l.blocking, ...l.unproven, ...l.worth, ...l.small.flatMap((k) => k.issues)];
    expect(new Set(all.map((i) => i.id)).size).toBe(r.result.issues.length);
    expect(l.small.map((k) => [k.name, k.issues.length])).toEqual([
      ["Defined terms", 6],
      ["Loose wording", 2],
      ["Spelling and numbering", 3],
    ]);
  });

  it("sends nothing while something is undecided, and never sets a blocking problem aside in a group", async () => {
    const r = await fresh(V1);
    const l = legalList(r);
    expect(() => act(r, { type: "approve-questions", issueIds: l.worth.map((i) => i.id) })).toThrow(/not decided yet/);
    expect(() => act(r, { type: "set-aside", issueIds: [l.blocking[0].id], note: "x" })).toThrow(/needs its own decision/);
  });

  it("approves and hands over all questions in one step, with each event recorded once", async () => {
    const r = await sent();
    const c = r.checklists[0];
    expect(c).toMatchObject({ status: "sent", approvedBy: "Dana (Legal)" });
    expect(c.link).toMatch(/^[0-9a-f]{64}$/);
    expect(c.issueIds).toHaveLength(9 + legalList(r).worth.length);
    expect(r.audit.filter((e) => e.action === "checklist-approved")).toHaveLength(1);
    expect(new Set(r.audit.map((e) => e.id)).size).toBe(r.audit.length);
  });

  it("keeps a person's own words for a question", async () => {
    let r = await fresh(V1);
    const id = legalList(r).blocking[0].id;
    r = act(r, { type: "edit-question", issueId: id, text: "Which minimum applies to feeder funds?" });
    r = act(r, { type: "add-to-checklist", issueIds: [id] });
    expect(r.audit.at(-1)!.detail).toContain("Which minimum applies to feeder funds?");
  });
});

describe("the corrected file", () => {
  it("closes what matches the answers and brings back only the rest", async () => {
    const v2 = checkAnswers(await answered(), await fresh(V2));
    const by = (x: string) => v2.answers!.checks.filter((c) => c.result === x).map((c) => c.title);
    expect(by("back")).toEqual(["Annex C is referenced but not attached"]);
    expect(by("settled").length).toBe(v2.answers!.checks.length - 1);
    expect(v2.answers!.checks.find((c) => c.title.startsWith("Minimum"))!.why).toBe(
      "The new file says $1,000,000 in every place it was asked about.",
    );
    expect(v2.answers!.keptAside).toBeGreaterThan(0);
    const open = v2.result.issues.filter((i) => statusOf(v2, i.id) === "open").map((i) => i.title);
    expect(open).toEqual(["Annex C is referenced but not attached"]);
    expect(summarize(v2).counts.openS1).toBe(1);
  });

  it("comes back when it does not say what the fund answered", async () => {
    const other = await answered((t) => (t.startsWith("Minimum") ? { value: "$500,000" } : {}));
    const v2 = checkAnswers(other, await fresh(V2));
    const issue = v2.result.issues.find((i) => i.ruleId === "ANSWER")!;
    expect(issue).toMatchObject({ severity: "S1", title: "The fund answered $500,000, and the new file says something else" });
    expect(statusOf(v2, issue.id)).toBe("open");
  });

  it("has a person read the new wording when the question was about meaning", async () => {
    const v1 = await answered();
    const asked = v1.result.issues.find((i) => i.title.startsWith("Annex C"))!;
    asked.layer = "ai"; // as if the AI had raised it
    asked.ruleId = "AI";
    const v2 = checkAnswers(v1, await fresh(V2));
    const back = legalList(v2).back.map((x) => x.issue);
    expect(back.map((i) => i.title)).toContain("Read the new wording: annex C is referenced but not attached");
    expect(back.find((i) => i.ruleId === "ANSWER")!.evidence[0]).toMatchObject({ sectionId: "3.2" });
  });

  it("does not ask twice about a place where the AI still finds a problem", async () => {
    const name = "kestrel-bay-subscription-booklet-v2.docx";
    const v2 = checkAnswers(
      await buildDemoRound1("Tester"),
      reviewOf(await analyze(sample(name), name, "docx", { ai: "saved" }), "v2", name),
    );
    const count = (x: string) => v2.answers!.checks.filter((c) => c.result === x).length;
    expect([v2.answers!.checks.length, count("settled"), count("no-change"), count("back")]).toEqual([22, 14, 3, 5]);
    const signature = v2.result.issues.filter((i) => /signature (page|block)/i.test(i.title));
    expect(signature.map((i) => i.layer)).toEqual(["ai"]);
    expect(legalList(v2).back.map((x) => x.issue.id)).toContain(signature[0].id);
  });

  it("never closes a blocking problem on the fund's word alone", async () => {
    const v2 = checkAnswers(
      await answered((t) => (t.startsWith("Annex C") ? { outcome: "not-applicable", note: "Not needed." } : {})),
      await fresh(V2),
    );
    const c = v2.answers!.checks.find((x) => x.title.startsWith("Annex C"))!;
    expect(c).toMatchObject({ result: "back", why: expect.stringContaining("a person decides") });
    expect(statusOf(v2, c.findingId!)).toBe("open");
  });
});
