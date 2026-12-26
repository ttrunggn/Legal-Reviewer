// Where one finding stands. No entry in `decisions` means nobody has decided yet.
import type { IssueStatus, Review } from "../types";

// Closed as a question. "Fund resolved" still waits for the corrected file (see signoff/state.ts).
export const RESOLVED: IssueStatus[] = ["fund-resolved", "fund-not-applicable", "dismissed", "accepted"];

export function statusOf(review: Pick<Review, "decisions">, issueId: string): IssueStatus {
  return review.decisions[issueId]?.status ?? "open";
}

export const isResolved = (review: Pick<Review, "decisions">, issueId: string) => RESOLVED.includes(statusOf(review, issueId));
