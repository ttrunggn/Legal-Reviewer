// The review workflow: fund checklist steps, refusals and the readiness gate.
import { describe, expect, it } from "vitest";
import { ActionError, applyAction, readiness, statusOf, type ReviewAction } from "@core/review/workflow";
import { checklistEmail } from "@core/review/export";
import { migrateReview } from "@core/review/migrate";
import type { Review } from "@core/types";
import { analyzeSample, readAll, reviewOf } from "./helpers";

describe("fund checklist workflow", async () => {
  const result = await analyzeSample("lanternfield-subscription-agreement.docx");
  const ids = result.issues.map((i) => i.id);
  let r: Review = reviewOf(result);
  const run = (a: ReviewAction) => {
    r = applyAction(r, "Tester", a).review;
  };
  const refuses = (actor: string, a: ReviewAction) => expect(() => applyAction(r, actor, a)).toThrow(ActionError);

  it("starts blocked and refuses actions without a name or a reason", () => {
    expect(readiness(r)).toBe("blocked");
    refuses("", { type: "add-to-checklist", issueIds: [ids[0]] });
    refuses("Tester", { type: "dismiss", issueId: ids[0], note: " " });
  });
  it("puts findings on one draft and keeps the document blocked while the fund has not answered", () => {
    run({ type: "add-to-checklist", issueIds: ids });
    expect(r.checklists).toHaveLength(1);
    expect(readiness(r)).toBe("blocked");
    const cid = r.checklists[0].id;
    refuses("Tester", { type: "mark-sent", checklistId: cid });
    run({ type: "approve-checklist", checklistId: cid });
    refuses("Tester", { type: "remove-from-checklist", checklistId: cid, issueId: ids[0] });
    run({ type: "mark-sent", checklistId: cid });
    expect(ids.every((id) => statusOf(r, id) === "sent-to-fund")).toBe(true);
    expect(readiness(r)).toBe("blocked");
    refuses("Tester", { type: "record-response", checklistId: cid, issueId: ids[0], outcome: "resolved", note: "" });
  });
  it("waits for the corrected file once the fund has said that everything is resolved", () => {
    const cid = r.checklists[0].id;
    for (const id of ids) run({ type: "record-response", checklistId: cid, issueId: id, outcome: "resolved", note: "Fixed." });
    expect(r.checklists[0].status).toBe("answered");
    expect(readiness(r)).toBe("to-sign");
    expect(readiness(readAll(r))).toBe("to-sign"); // this file still has the errors, whoever reads it
    expect(r.audit.every((e) => e.actor === "Tester")).toBe(true);
  });
  it("lists the three groups in order, S1 first in each", () => {
    const { body } = checklistEmail(r, r.checklists[0]);
    const pos = ["TO ADD OR COMPLETE", "TO CLARIFY", "TO CORRECT"].map((h) => body.indexOf(h));
    expect(pos.every((x) => x >= 0) && pos[0] < pos[1] && pos[1] < pos[2]).toBe(true);
    const sevs = body
      .split("TO CLARIFY")[1]
      .split("TO CORRECT")[0]
      .split("\n[ ]")
      .slice(1)
      .map((l) => /\[S(\d)/.exec(l)?.[1]);
    expect(sevs.join("")).toBe([...sevs].sort().join(""));
  });
  it("opens a review saved by the first version of the app", () => {
    const old = { ...reviewOf(result), schemaVersion: undefined, checklists: undefined, queries: [] } as unknown as Review;
    const m = migrateReview(old);
    expect(m.schemaVersion).toBe(3);
    expect(m.checklists).toEqual([]);
    expect(m.signOff.sections).toEqual({}); // nobody signed anything then, so nothing counts as signed now
  });
});
