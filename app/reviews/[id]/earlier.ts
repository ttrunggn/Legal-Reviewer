// What the same fund answered earlier on the same kind of problem, in words. It is a suggestion only: a person
// still decides (src/core/learning/precedents.ts).
import type { PrecedentMatch } from "@core/learning/precedents";

// The fund said it was resolved, and it is still in a later version of the same contract.
export const isRepeat = (p: PrecedentMatch) => p.sameDocument && !p.newPlace && p.answer.outcome === "resolved";

// The same kind of error in a clause the fund was not asked about is only similar: the fund never said that
// one was resolved.
export function answerText(p: PrecedentMatch) {
  if (isRepeat(p)) return "the fund said this was resolved, but it is still in this version.";
  if (p.answer.outcome === "resolved") return p.newPlace ? "the fund resolved a similar error in another clause." : "the fund resolved it.";
  return p.newPlace ? "the fund said no change is needed on a similar item in another clause." : "the fund said no change is needed.";
}

// The same in a few words, for a note that is closed.
export const earlierLabel = (list: PrecedentMatch[]) =>
  list.some(isRepeat)
    ? "Said resolved, still here"
    : list.every((p) => p.newPlace)
      ? "Similar to one answered before"
      : "The fund answered this before";
