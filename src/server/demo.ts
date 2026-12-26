// Demo for the closed loop: builds round 1 of the Kestrel Bay booklet as if it had already gone to
// the fund and come back answered. Every step goes through the normal workflow rules
// (applyAction), so the audit trail shows exactly what happened, marked as a sample.
//
// There is at most one demo round 1. Loading it again replaces the earlier one in place (same
// review id, fresh checklist and fund answers), so the fund answers are never counted twice on the
// Learning from funds page or in the precedents shown on round 2. The audit trail is append-only,
// so the earlier load stays in it, followed by a "demo-reloaded" event and the new setup steps.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { analyze } from "./analyze";
import { createReview } from "./new-review";
import { ConflictError, type ReviewStore } from "./store";
import { applyAction, needsHumanReview } from "@core/review/workflow";
import type { AuditEvent, Issue, Review } from "@core/types";
import { newReview } from "@core/review/migrate";
import type { FundAnswer } from "@core/review/fund-side";
import { viewSections } from "@core/signoff/state";

interface Script {
  default: FundAnswer;
  answers: (FundAnswer & { ruleId: string; title: string })[];
}
export const readAnswers = async (file: string) =>
  JSON.parse(await readFile(path.join(process.cwd(), "samples", "demo", file), "utf8")) as Script;
export function answerFor(script: Script, issue: Issue): FundAnswer {
  const { outcome, value, note } =
    script.answers.find((x) => x.ruleId === issue.ruleId && issue.title.toLowerCase().includes(x.title.toLowerCase())) ?? script.default;
  return { outcome, ...(value ? { value } : {}), note };
}

const FILE_NAME = "kestrel-bay-subscription-booklet.docx";
const CORRECTED = "kestrel-bay-subscription-booklet-v2.docx";
const DETAIL_PREFIX = "Demo round 1:";

// A demo round 1 review. Reviews saved before the `demo` marker existed are recognised by their
// first audit event, which the demo has always written.
export const isDemoRound1 = (r: Review) =>
  r.demo === "closed-loop-round-1" || (r.audit[0]?.action === "review-created" && r.audit[0].detail.startsWith(DETAIL_PREFIX));

export async function buildDemoRound1(actor: string, id?: string): Promise<Review> {
  const dir = path.join(process.cwd(), "samples");
  const script = await readAnswers("kestrel-round1-fund-answers.json");
  const result = await analyze(await readFile(path.join(dir, FILE_NAME)), FILE_NAME, "docx", { ai: "saved", id });
  const who = `${actor} (sample)`;
  let review: Review = {
    ...newReview(
      result,
      FILE_NAME,
      who,
      `${DETAIL_PREFIX} added ${FILE_NAME}. The questions and the fund's answers below are made up for this sample.`,
    ),
    demo: "closed-loop-round-1",
  };
  const step = (a: Parameters<typeof applyAction>[2]) => {
    review = applyAction(review, who, a).review;
  };
  // The reader of round 1 went through every section. The ones with a blocking finding could only be read,
  // not signed, so round 2 shows what has to be read again and what does not.
  for (const s of viewSections(review)) step({ type: "sign-section", sectionId: s.id, as: s.blocking.length > 0 ? "read" : "signed" });
  const ids = result.issues.filter((i) => !needsHumanReview(review, i)).map((i) => i.id);
  step({ type: "add-to-checklist", issueIds: ids });
  const cid = review.checklists[0].id;
  step({ type: "approve-checklist", checklistId: cid });
  step({ type: "mark-sent", checklistId: cid });
  for (const id of ids) {
    const issue = result.issues.find((i) => i.id === id)!;
    const a = answerFor(script, issue);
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
    actor: `${actor} (sample)`,
    action: "demo-reloaded",
    detail:
      "The sample was opened again from the start: the earlier questions and answers were replaced by a fresh copy. The events above are from before that.",
  };
  const events = [reloaded, ...fresh.audit];
  const review: Review = { ...fresh, rev: before.rev, createdAt: before.createdAt, audit: [...before.audit, ...events] };
  await store.update(review, events);
  return { id: review.id, replaced: true };
}

// Opens the corrected file as the answer to round 1, so its page always starts with what the fund's answers
// settled. Round 1 is put back to how the fund answered it first, whatever was opened before.
export async function openAnsweredSample(store: ReviewStore, actor: string): Promise<{ id: string; first: string }> {
  const first = await loadDemoRound1(store, actor).catch(async (e) => {
    // Somebody else opened it at the same moment: theirs is just as fresh.
    const theirs = e instanceof ConflictError && (await store.list()).find(isDemoRound1);
    if (!theirs) throw e;
    return theirs;
  });
  const review = await createReview(
    store,
    { buffer: await readFile(path.join(process.cwd(), "samples", CORRECTED)), name: CORRECTED, format: "docx" },
    { actor, ai: "saved", launch: async () => {}, answers: (await store.get(first.id)) ?? undefined },
  );
  return { id: review.id, first: first.id };
}
