// Finds the questions a link belongs to. The link holds 64 random characters, so it cannot be guessed.
import { fundPage, type FundPage } from "@core/review/fund-side";
import type { FundChecklist, Review } from "@core/types";
import { aiProvider, isAiLive } from "./ai";
import { answerFor, readAnswers } from "./demo";
import { FUND_SIDE, sampleOf } from "./samples";
import type { ReviewStore } from "./store";

export async function findByLink(store: ReviewStore, token: string): Promise<{ review: Review; checklist: FundChecklist } | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  for (const review of await store.list()) {
    const checklist = review.checklists.find((c) => c.link === token);
    if (checklist) return { review, checklist };
  }
  return null;
}

// Only an invented sample comes with invented answers.
export async function pageFor(review: Review, c: FundChecklist, all: Review[]): Promise<FundPage> {
  const side = FUND_SIDE[sampleOf(review.fileName) ?? ""];
  const script = side && (await readAnswers(side.answers));
  const readBy = isAiLive() && review.result.ai.status !== "not-run" ? aiProvider().label : undefined;
  return fundPage(review, c, all, script && ((i) => answerFor(script, i)), readBy);
}
