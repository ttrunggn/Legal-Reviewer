// The one list the Legal team goes through before anything is sent to the fund: what has to be settled before
// the form, what is worth asking, and the small things, put together by kind so that they cost one decision
// instead of one each. Nothing is hidden: a kind always shows its count and its lines.
import type { Issue, Review } from "../types";
import { needsHumanReview } from "./workflow";

export interface SmallKind {
  key: string;
  name: string;
  note: string;
  issues: Issue[];
}
export interface LegalList {
  back: { issue: Issue; answer: string }[]; // on a corrected file: what the fund's answer did not settle
  blocking: Issue[]; // each needs a decision of its own
  unproven: Issue[]; // the AI's quote is not in the contract: a person checks it first
  worth: Issue[]; // asked unless somebody drops it
  small: SmallKind[];
}

// Measured on the untouched text of one real contract of 500 paragraphs (docs/EVALUATION-LOG.md, run 8):
// how many of the rules' findings of each kind were worth sending to the fund.
const KINDS: { key: string; name: string; note: string; is: (i: Issue) => boolean }[] = [
  {
    key: "terms",
    name: "Defined terms",
    note: "On a real contract, 1 of 29 lines of this kind was worth asking about.",
    is: (i) => i.ruleId.startsWith("R-TERM"),
  },
  {
    key: "wording",
    name: "Loose wording",
    note: "On a real contract, none of 5 lines of this kind was worth asking about.",
    is: (i) => i.ruleId === "R-VAGUE",
  },
  { key: "slips", name: "Spelling and numbering", note: "Small slips in the text.", is: (i) => /^R-(SPELL|REPEAT|NUMBER)/.test(i.ruleId) },
  { key: "notes", name: "Other small notes", note: "The app marks these as notes only.", is: (i) => i.severity === "S3" },
];
// Rules that were wrong each time on that contract come after the others.
const OFTEN_WRONG = new Set(["R-PLACEHOLDER", "S-LIMIT", "S-TAX"]);
const FIRST = ["ANSWER", "R-FACT", "S-ELIGIBILITY", "AI", "R-ATTACH"];
const rank = (i: Issue) => {
  if (OFTEN_WRONG.has(i.ruleId)) return 99;
  const at = FIRST.indexOf(i.ruleId);
  return at < 0 ? 50 : at;
};
const byWeight = (list: Issue[]) => [...list].sort((a, b) => rank(a) - rank(b));

const isSmall = (i: Issue) => i.layer === "rule" && i.ruleId !== "ANSWER" && i.severity !== "S1" && KINDS.some((k) => k.is(i));

export function legalList(review: Review): LegalList {
  const issues = review.result.issues;
  const back = (review.answers?.checks ?? []).flatMap((c) => {
    const issue = c.findingId && issues.find((i) => i.id === c.findingId);
    return issue ? [{ issue, answer: c.answer }] : [];
  });
  const again = new Set(back.map((x) => x.issue.id));
  const rest = issues.filter((i) => !again.has(i.id));
  const small = rest.filter((i) => isSmall(i));
  const left = new Set(small.map((i) => i.id));
  return {
    back,
    blocking: byWeight(rest.filter((i) => i.severity === "S1" && !needsHumanReview(review, i))),
    unproven: rest.filter((i) => needsHumanReview(review, i)),
    worth: byWeight(rest.filter((i) => i.severity !== "S1" && !left.has(i.id) && !needsHumanReview(review, i))),
    small: KINDS.map(({ key, name, note, is }) => {
      const mine = small.filter((i) => left.has(i.id) && is(i));
      for (const i of mine) left.delete(i.id);
      return { key, name, note, issues: mine };
    }).filter((k) => k.issues.length > 0),
  };
}

// What one problem is for the Legal team, in every view of the contract.
export type Weight = "back" | "must" | "check" | "worth" | "small";
export interface Weighed {
  weight: Weight;
  answer?: string; // back: what the fund said the first time
}
export function weigh(l: LegalList): Map<string, Weighed> {
  return new Map<string, Weighed>([
    ...l.back.map((x): [string, Weighed] => [x.issue.id, { weight: "back", answer: x.answer }]),
    ...l.blocking.map((i): [string, Weighed] => [i.id, { weight: "must" }]),
    ...l.unproven.map((i): [string, Weighed] => [i.id, { weight: "check" }]),
    ...l.worth.map((i): [string, Weighed] => [i.id, { weight: "worth" }]),
    ...l.small.flatMap((k) => k.issues).map((i): [string, Weighed] => [i.id, { weight: "small" }]),
  ]);
}
