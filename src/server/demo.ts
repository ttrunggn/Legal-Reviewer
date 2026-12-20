// Demo for the closed loop: builds round 1 of the Kestrel Bay booklet as if it had already gone to
// the fund and come back answered. Every step goes through the normal workflow rules
// (applyAction), so the audit trail shows exactly what happened, marked as demo setup.
//
// There is at most one demo round 1. Loading it again replaces the earlier one in place (same
// review id, fresh checklist and fund answers), so the fund answers are never counted twice on the
// Learning from funds page or in the precedents shown on round 2. The audit trail is append-only,
// so the earlier load stays in it, followed by a "demo-reloaded" event and the new setup steps.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { analyze } from "./analyze";
import type { ReviewStore } from "./store";
import { applyAction, needsHumanReview } from "@core/review/workflow";
import type { AuditEvent, Review } from "@core/types";
import { newReview } from "@core/review/migrate";

interface DemoAnswer {
  ruleId: string;
  title: string;
  outcome: "resolved" | "not-applicable";
  note: string;
}

const FILE_NAME = "kestrel-bay-subscription-booklet.docx";
const DETAIL_PREFIX = "Demo round 1:";

// A demo round 1 review. Reviews saved before the `demo` marker existed are recognised by their
// first audit event, which the demo has always written.
export const isDemoRound1 = (r: Review) =>
  r.demo === "closed-loop-round-1" || (r.audit[0]?.action === "review-created" && r.audit[0].detail.startsWith(DETAIL_PREFIX));

export async function buildDemoRound1(actor: string, id?: string): Promise<Review> {
  const dir = path.join(process.cwd(), "samples");
  const script = JSON.parse(await readFile(path.join(dir, "demo", "kestrel-round1-fund-answers.json"), "utf8")) as {
    default: { outcome: "resolved" | "not-applicable"; note: string };
    answers: DemoAnswer[];
  };
  const result = await analyze(await readFile(path.join(dir, FILE_NAME)), FILE_NAME, "docx", { ai: false, id });
  const who = `${actor} (demo setup)`;
  let review: Review = {
    ...newReview(
      result,
      FILE_NAME,
      who,
      `${DETAIL_PREFIX} reviewed ${FILE_NAME}; the checklist and the fund's answers below are prefilled from samples/demo/kestrel-round1-fund-answers.json (invented).`,
    ),
    demo: "closed-loop-round-1",
  };
  const step = (a: Parameters<typeof applyAction>[2]) => {
    review = applyAction(review, who, a).review;
  };
  const ids = result.issues.filter((i) => !needsHumanReview(review, i)).map((i) => i.id);
  step({ type: "add-to-checklist", issueIds: ids });
  const cid = review.checklists[0].id;
  step({ type: "approve-checklist", checklistId: cid });
  step({ type: "mark-sent", checklistId: cid });
  for (const id of ids) {
    const issue = result.issues.find((i) => i.id === id)!;
    const a =
      script.answers.find((x) => x.ruleId === issue.ruleId && issue.title.toLowerCase().includes(x.title.toLowerCase())) ?? script.default;
    step({ type: "record-response", checklistId: cid, issueId: id, outcome: a.outcome, note: a.note });
  }
  return review;
}

// Loads the demo into the store: creates it the first time, replaces it in place after that.
export async function loadDemoRound1(store: ReviewStore, actor: string): Promise<{ id: string; replaced: boolean }> {
  const existing = (await store.list()).filter(isDemoRound1);
  if (existing.length === 0) {
    const review = await buildDemoRound1(actor);
    await store.create(review);
    return { id: review.id, replaced: false };
  }
  // The newest demo review is the one kept. (Older duplicates can only come from before this fix.)
  const target = existing[0];
  const before = (await store.get(target.id)) ?? target;
  const fresh = await buildDemoRound1(actor, target.id);
  const reloaded: AuditEvent = {
    id: crypto.randomUUID(),
    at: fresh.createdAt,
    actor: `${actor} (demo setup)`,
    action: "demo-reloaded",
    detail:
      "Demo round 1 loaded again: the earlier checklist and fund answers were replaced by a fresh copy, so they are not counted twice. The events above are the earlier load.",
  };
  const events = [reloaded, ...fresh.audit];
  const review: Review = { ...fresh, createdAt: before.createdAt, audit: [...before.audit, ...events] };
  await store.update(review, events);
  return { id: review.id, replaced: true };
}
