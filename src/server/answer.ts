// What the browser gets for one review: the review with its summary and the fund's earlier answers.
// The bookkeeping of the AI reading stays on the server.
import { precedentsFor } from "@core/learning/precedents";
import { readiness, summarize } from "@core/review/workflow";
import type { Review } from "@core/types";
import type { ReviewStore } from "./store";

export async function reviewAnswer(store: ReviewStore, review: Review) {
  const all = await store.list();
  return {
    review: { ...review, aiJob: undefined, rev: undefined },
    readiness: readiness(review, all),
    summary: summarize(review, all),
    precedents: precedentsFor(review, all),
  };
}
