// The fund's answers, checked against its corrected file. What matches closes by itself; the rest goes back
// to the Legal team. Nothing that blocks the form is ever closed on the fund's word alone.
import { collectPrecedents, matchPrecedents } from "../learning/precedents";
import type { AnswerCheck, FundResponse, Issue, Review } from "../types";
import { sortIssues } from "../checks/engine";
import { hash } from "../checks/util";
import { statusOf } from "./status";
import { questionOf } from "./workflow";

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9$%.,]+/g) ?? []);
function likeness(a: string, b: string): number {
  const [x, y] = [words(a), words(b)];
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.max(1, x.size + y.size - both);
}
const plain = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const quotesOf = (i: Issue) => `${i.ruleId}|${i.category}|${i.evidence.map((e) => plain(e.quote)).join("|")}`;

// The same clause in the new file: the paragraph of the same section that reads most like the old one.
function sameClause(prev: Review, next: Review, e: Issue["evidence"][number], least: number) {
  const old = prev.result.doc.paragraphs[e.paraIdx]?.text ?? e.quote;
  const best = next.result.doc.paragraphs
    .filter((p) => p.sectionId === e.sectionId)
    .map((p) => ({ p, like: likeness(old, p.text) }))
    .sort((a, b) => b.like - a.like)[0];
  return best && best.like >= least ? best.p : null;
}

// A question that goes back to the Legal team although no rule finds a problem in the new file.
function comeBack(
  i: Issue,
  next: Review,
  places: { idx: number; text: string }[],
  text: { title: string; why: string; ask: string },
): Issue {
  const short = (s: string) => (s.length > 400 ? s.slice(0, s.lastIndexOf(" ", 400)) : s);
  return {
    ...i,
    id: `ANSWER-${hash(`${i.id}|${text.title}`)}`,
    docId: next.id,
    layer: "rule",
    ruleId: "ANSWER",
    title: text.title,
    description: text.why,
    evidence: places.map((p) => ({
      paraIdx: p.idx,
      sectionId: next.result.doc.paragraphs[p.idx]?.sectionId ?? null,
      quote: short(p.text),
    })),
    counselQuestion: text.ask,
    suggestion: text.ask,
    fix: undefined,
    needsReview: undefined,
  };
}

export function checkAnswers(prev: Review, next: Review): Review {
  const review: Review = structuredClone(next);
  const at = new Date().toISOString();
  const log = (action: string, detail: string, issueId?: string) =>
    review.audit.push({ id: crypto.randomUUID(), at, actor: "Legal Reviewer", action, detail, ...(issueId ? { issueId } : {}) });
  const precedents = collectPrecedents([prev]);
  // What the fund was asked, and is still in the new file.
  const again = new Map<string, Issue>();
  for (const i of review.result.issues) {
    const p = matchPrecedents(i, review, precedents).find((x) => x.sameDocument && !x.newPlace);
    if (p && !again.has(p.issueId)) again.set(p.issueId, i);
  }

  // `least`: how alike the wording has to be. A clause that was rewritten is still the one with that number.
  const clauses = (i: Issue, least: number) => {
    const found = i.evidence.map((e) => sameClause(prev, review, e, least)).filter((p) => p !== null);
    return found.filter((p, n) => found.findIndex((q) => q.idx === p.idx) === n);
  };
  const checks: AnswerCheck[] = [];
  const extra: Issue[] = [];
  const answers = new Map<string, FundResponse>(prev.checklists.flatMap((c) => Object.entries(c.responses)));
  for (const i of prev.result.issues) {
    const a = answers.get(i.id);
    if (!a) continue;
    const add = (result: AnswerCheck["result"], why: string, findingId?: string) =>
      checks.push({ issueId: i.id, title: i.title, answer: a.note, result, why, ...(findingId ? { findingId } : {}) });
    const still = again.get(i.id);
    if (still && a.outcome === "resolved") add("back", "The fund said it was corrected, and it is still in the new file.", still.id);
    else if (still && still.severity === "S1")
      add("back", "The fund says no change is needed. It has to be settled before the form, so a person decides.", still.id);
    else if (still) {
      review.decisions[still.id] = { status: "fund-not-applicable", by: a.by, at, note: a.note };
      log("closed-by-answer", `Closed on the fund's answer in the version before: ${still.title}. Answer: ${a.note}`, still.id);
      add("no-change", "The fund says no change is needed.");
    } else if (a.outcome === "not-applicable") add("settled", "The app no longer finds it in the new file.");
    else if (a.value && i.evidence.some((e) => e.quote.includes(a.value!))) {
      // Both places have to give the value the fund chose.
      const places = clauses(i, 0.5);
      const wrong = places.filter((p) => !p.text.includes(a.value!));
      if (wrong.length === 0) add("settled", `The new file says ${a.value} in every place it was asked about.`);
      else {
        const issue = comeBack(i, review, wrong, {
          title: `The fund answered ${a.value}, and the new file says something else`,
          why: `The question was: ${questionOf(prev, i)}`,
          ask: `You answered ${a.value}, but the corrected file does not say so here. Which is correct?`,
        });
        extra.push(issue);
        add("back", "The new file does not say what the fund answered.", issue.id);
      }
    } else if (i.layer === "ai") {
      // The rules cannot tell whether a problem of meaning is gone, and one AI reading can miss it.
      const places = clauses(i, 0);
      const found = review.result.issues.find(
        (x) => x.layer === "ai" && x.category === i.category && x.evidence.some((e) => places.some((p) => p.idx === e.paraIdx)),
      );
      if (found) {
        add("back", "The AI still finds a problem in the new wording.", found.id);
        continue;
      }
      const issue = comeBack(i, review, places.length > 0 ? places : [review.result.doc.paragraphs[0]], {
        title: `Read the new wording: ${i.title.charAt(0).toLowerCase()}${i.title.slice(1)}`,
        why: "This problem is about meaning, so a person has to say whether the new wording settles it.",
        ask: questionOf(prev, i),
      });
      extra.push(issue);
      add("back", "It is about meaning, so a person reads the new wording.", issue.id);
    } else add("settled", "The app no longer finds it in the new file.");
  }

  // What the Legal team set aside before stays aside while its words are the same. Something that blocks the
  // form is decided again in every version.
  const aside = new Map(
    prev.result.issues.filter((i) => statusOf(prev, i.id) === "dismissed").map((i) => [quotesOf(i), prev.decisions[i.id]]),
  );
  let keptAside = 0;
  for (const i of review.result.issues) {
    const d = aside.get(quotesOf(i));
    if (!d || i.severity === "S1" || statusOf(review, i.id) !== "open") continue;
    review.decisions[i.id] = { status: "dismissed", by: d.by, at, note: d.note };
    keptAside++;
    log("dismissed", `Still set aside, as in the version before: ${i.title}. Reason: ${d.note ?? "-"}`, i.id);
  }

  review.result.issues = sortIssues([...review.result.issues, ...extra]);
  review.answers = { reviewId: prev.id, fileName: prev.fileName, checks, keptAside };
  const count = (r: AnswerCheck["result"]) => checks.filter((c) => c.result === r).length;
  log(
    "checked-against-answers",
    `Checked against the fund's ${checks.length} answers to ${prev.fileName}: ${count("settled")} settled, ${count("no-change")} closed because the fund says no change is needed, ${count("back")} back to the Legal team.`,
  );
  return review;
}
