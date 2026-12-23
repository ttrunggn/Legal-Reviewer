// Closed loop: the fund's answers become the source of truth.
//
// 1. Precedents. Every answer a fund gives on a checklist item ("resolved" or "no change needed",
//    with its note) is kept as a precedent. When a later document of the same fund raises the same
//    issue, the reviewer sees what the fund answered before. One fund's answers are never shown on
//    another fund's document. A precedent is a suggestion only: it never changes a status by itself.
// 2. Fund-answer eval. The answers form a golden set built from real decisions: findings the fund
//    resolved are confirmed problems, findings the fund said need no change are false alarms.
//    Re-running the current checks on the documents already answered shows whether the checks
//    still find every confirmed problem and whether they keep raising the rejected ones.
// Precedents are read from saved reviews, so they need no extra table or storage.
import type { FundResponse, Issue, Review } from "../types";
import { runRuleChecks } from "../checks/engine";
import { fundKeyOf } from "../parse/fund";
import { familyOf } from "../review/versions";
import { needsHumanReview } from "../review/workflow";

export interface Precedent {
  reviewId: string;
  fileName: string;
  checklist: string; // "C-1"
  issueId: string;
  ruleId: string;
  category: string;
  title: string;
  quotes: string[];
  fund: string | null; // whose answer it is, read from the document (see parse/fund.ts)
  clause: string; // the text of the clause the finding was about
  answer: FundResponse;
}

export interface PrecedentMatch extends Precedent {
  sameDocument: boolean; // an earlier version of the same document
  newPlace: boolean; // the same kind of error, in a clause the earlier answer was not about
  similarity: number; // 0..1
}

const STOP = new Set([
  "the",
  "a",
  "an",
  "of",
  "in",
  "is",
  "to",
  "and",
  "or",
  "for",
  "but",
  "not",
  "as",
  "by",
  "on",
  "at",
  "it",
  "be",
  "this",
  "that",
  "with",
  "written",
  "case",
  "lower",
  "upper",
]);
const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9%$.]+/g, " ")
      .split(" ")
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );
function jaccard(a: Set<string>, b: Set<string>) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / Math.max(1, a.size + b.size - inter);
}
const clauseOf = (issue: Issue, review: Review) =>
  review.result.doc.paragraphs.find((p) => p.idx === issue.evidence[0]?.paraIdx)?.text ?? "";

export function collectPrecedents(reviews: Review[]): Precedent[] {
  const out: Precedent[] = [];
  for (const r of reviews) {
    if (!r.checklists?.some((c) => Object.keys(c.responses).length > 0)) continue;
    const fund = fundKeyOf(r.result.doc);
    for (const c of r.checklists) {
      for (const [issueId, answer] of Object.entries(c.responses)) {
        const i = r.result.issues.find((x) => x.id === issueId);
        if (!i) continue;
        out.push({
          reviewId: r.id,
          fileName: r.fileName,
          checklist: `C-${c.number}`,
          issueId,
          ruleId: i.ruleId,
          category: i.category,
          title: i.title,
          quotes: i.evidence.map((e) => e.quote),
          fund,
          clause: clauseOf(i, r),
          answer,
        });
      }
    }
  }
  return out;
}

// What a rule finding is about: the term, word or phrase it names (the first quoted text in its
// title), otherwise the title without the values after the colon. "Exhibit D is referenced but not
// attached" and "Annex C is referenced but not attached" are about different things.
const subjectOf = (title: string) =>
  (title.match(/["“]([^"”]+)["”]/)?.[1] ?? title.split(": ")[0]).toLowerCase().replace(/\s+/g, " ").trim();

// These checks can flag the same words in unrelated clauses ("[●]", "as soon as practicable"), so an
// answer applies only to the clause it was given for. For amounts, blanks and hidden instructions
// the flagged words may change between versions, and the clause alone identifies the issue.
const SAME_CLAUSE_AND_WORDS = new Set(["R-VAGUE", "R-REPEAT"]);
const SAME_CLAUSE = new Set(["R-PLACEHOLDER", "R-AMOUNT", "R-INJECT"]);
// These find each place an error occurs, so the same words in another clause are a new error, not
// one the fund has already dealt with.
const PER_PLACE = new Set(["R-TERM-CASE", "R-SPELL", "R-XREF"]);
const CLAUSE_SIMILARITY = 0.5;

function sameIssue(issue: Issue, clause: string, p: Precedent): boolean {
  if (p.ruleId !== issue.ruleId || p.category !== issue.category) return false;
  const inSameClause = jaccard(tokens(clause), tokens(p.clause)) >= CLAUSE_SIMILARITY;
  if (SAME_CLAUSE.has(issue.ruleId)) return inSameClause;
  // The AI layer words its titles freely, so its findings are compared by clause and wording.
  if (issue.ruleId === "AI") return inSameClause && similarityOf(issue, p) >= CLAUSE_SIMILARITY;
  if (subjectOf(issue.title) !== subjectOf(p.title)) return false;
  return SAME_CLAUSE_AND_WORDS.has(issue.ruleId) ? inSameClause : true;
}

function inNewPlace(issue: Issue, review: Review, p: Precedent): boolean {
  if (!PER_PLACE.has(issue.ruleId)) return false;
  const texts = issue.evidence.map((e) => review.result.doc.paragraphs.find((x) => x.idx === e.paraIdx)?.text ?? "");
  return !texts.some((t) => jaccard(tokens(t), tokens(p.clause)) >= CLAUSE_SIMILARITY);
}

const similarityOf = (issue: Issue, p: Precedent) =>
  jaccard(tokens(`${issue.title} ${issue.evidence.map((e) => e.quote).join(" ")}`), tokens(`${p.title} ${p.quotes.join(" ")}`));

// Earlier answers from the same fund on the same issue. When either document does not name its
// fund, nothing is shown. Answers on an earlier version of the same document come first.
export function matchPrecedents(issue: Issue, review: Review, precedents: Precedent[]): PrecedentMatch[] {
  const fund = fundKeyOf(review.result.doc);
  if (!fund) return [];
  const clause = clauseOf(issue, review);
  const fam = familyOf(review.fileName);
  return precedents
    .filter((p) => p.reviewId !== review.id && p.fund === fund && sameIssue(issue, clause, p))
    .map((p) => ({
      ...p,
      sameDocument: familyOf(p.fileName) === fam,
      newPlace: inNewPlace(issue, review, p),
      similarity: similarityOf(issue, p),
    }))
    .sort(
      (a, b) => Number(b.sameDocument) - Number(a.sameDocument) || b.similarity - a.similarity || b.answer.at.localeCompare(a.answer.at),
    )
    .slice(0, 2);
}

export function precedentsFor(review: Review, all: Review[]): Record<string, PrecedentMatch[]> {
  const precedents = collectPrecedents(all);
  const out: Record<string, PrecedentMatch[]> = {};
  if (precedents.length === 0) return out;
  for (const i of review.result.issues) {
    if (needsHumanReview(review, i)) continue;
    const m = matchPrecedents(i, review, precedents);
    if (m.length) out[i.id] = m;
  }
  return out;
}

// ---- Fund-answer eval ----------------------------------------------------------------------

export interface FundEvalDoc {
  reviewId: string;
  fileName: string;
  confirmed: number; // findings the fund resolved (real problems)
  confirmedStillFound: number;
  rejected: number; // findings the fund said need no change (false alarms)
  rejectedStillRaised: number;
  missed: { title: string; note: string }[];
  repeated: { title: string; note: string }[];
}
export interface FundEvalByCheck {
  ruleId: string;
  confirmed: number;
  rejected: number;
}
export interface FundEval {
  documents: FundEvalDoc[];
  byCheck: FundEvalByCheck[];
  totals: { answers: number; confirmed: number; rejected: number; recall: number | null; repeatRate: number | null };
}

const sameFinding = (a: Issue, ruleId: string, category: string, quotes: string[]) =>
  a.ruleId === ruleId &&
  a.category === category &&
  a.evidence.some((e) =>
    quotes.some(
      (q) =>
        q.toLowerCase() === e.quote.toLowerCase() ||
        q.toLowerCase().includes(e.quote.toLowerCase()) ||
        e.quote.toLowerCase().includes(q.toLowerCase()),
    ),
  );

// Re-runs the current rule checks on every document a fund has answered, using the document as it
// was read at the time (saved with the review), and compares with the fund's answers.
// AI findings are counted in byCheck but not re-run (that would call the API on every past review).
export function runFundEval(reviews: Review[]): FundEval {
  const documents: FundEvalDoc[] = [];
  const byCheck = new Map<string, FundEvalByCheck>();
  for (const r of reviews) {
    const answered = collectPrecedents([r]);
    if (answered.length === 0) continue;
    const current = runRuleChecks(r.result.doc).issues;
    const d: FundEvalDoc = {
      reviewId: r.id,
      fileName: r.fileName,
      confirmed: 0,
      confirmedStillFound: 0,
      rejected: 0,
      rejectedStillRaised: 0,
      missed: [],
      repeated: [],
    };
    for (const p of answered) {
      const bc = byCheck.get(p.ruleId) ?? { ruleId: p.ruleId, confirmed: 0, rejected: 0 };
      byCheck.set(p.ruleId, bc);
      const isRule = p.ruleId !== "AI";
      const found = isRule && current.some((i) => sameFinding(i, p.ruleId, p.category, p.quotes));
      if (p.answer.outcome === "resolved") {
        bc.confirmed++;
        if (!isRule) continue;
        d.confirmed++;
        if (found) d.confirmedStillFound++;
        else d.missed.push({ title: p.title, note: p.answer.note });
      } else {
        bc.rejected++;
        if (!isRule) continue;
        d.rejected++;
        if (found) {
          d.rejectedStillRaised++;
          d.repeated.push({ title: p.title, note: p.answer.note });
        }
      }
    }
    documents.push(d);
  }
  const sum = (f: (d: FundEvalDoc) => number) => documents.reduce((n, d) => n + f(d), 0);
  const confirmed = sum((d) => d.confirmed);
  const rejected = sum((d) => d.rejected);
  const checks = Array.from(byCheck.values()).sort((a, b) => b.confirmed + b.rejected - (a.confirmed + a.rejected));
  return {
    documents,
    byCheck: checks,
    totals: {
      answers: checks.reduce((n, c) => n + c.confirmed + c.rejected, 0),
      confirmed,
      rejected,
      recall: confirmed ? sum((d) => d.confirmedStillFound) / confirmed : null,
      repeatRate: rejected ? sum((d) => d.rejectedStillRaised) / rejected : null,
    },
  };
}
