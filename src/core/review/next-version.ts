// A later version of a contract somebody has worked on: the fund's answers are checked first, so only what is
// still open comes back, and signatures stay where nothing changed.
import type { Review } from "../types";
import { carryOver, carryText } from "../signoff/carry";
import { checkAnswers } from "./answers";

export function followUp(before: Review, fresh: Review): Review {
  const answered = before.checklists.some((c) => Object.keys(c.responses).length > 0);
  const review = answered ? checkAnswers(before, fresh) : fresh;
  review.signOff = carryOver(before, review);
  review.audit.push({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    actor: "Legal Reviewer",
    action: "compared-with-earlier-version",
    detail: carryText(before, review),
  });
  return review;
}
