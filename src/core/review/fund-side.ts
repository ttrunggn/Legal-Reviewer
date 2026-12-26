// The fund's side: a page opened by a link that only the fund gets. It shows the questions and the quoted
// words, never the rest of the contract, the notes or other reviews. Each question can be answered once, and
// the link closes when the corrected file has been checked.
import type { AuditEvent, FundChecklist, Issue, Review } from "../types";
import { fundNameOf } from "../parse/fund";
import { where } from "./export";
import { correctedFile } from "./versions";
import { ActionError, applyAction, groupedItems, questionOf, valuesOf } from "./workflow";

export interface FundAnswer {
  outcome: "resolved" | "not-applicable";
  value?: string; // of the values in conflict, the right one
  note: string;
}
export interface FundQuestion {
  id: string;
  question: string;
  quotes: { where: string; quote: string; mark?: string }[]; // mark: the few words the question is about
  values: string[]; // to choose from, when the contract gives several
  answer?: FundAnswer;
  invented?: FundAnswer; // samples only
}
export interface FundPage {
  title: string;
  fileName: string;
  questions: FundQuestion[];
  sample: boolean; // an invented sample: invented answers and an invented corrected file can be used
  readBy?: string; // the company whose AI reads the corrected file, when one does
  done: boolean; // the corrected file has been checked, so the link is closed
}

const answer = (a: FundAnswer): FundAnswer => ({ outcome: a.outcome, ...(a.value ? { value: a.value } : {}), note: a.note });

export function fundPage(review: Review, c: FundChecklist, all: Review[], invented?: (i: Issue) => FundAnswer, readBy?: string): FundPage {
  return {
    title: fundNameOf(review.result.doc) ?? review.fileName,
    fileName: review.fileName,
    sample: !!invented,
    ...(readBy ? { readBy } : {}),
    done: correctedFile(review, all) === "received",
    questions: groupedItems(review, c.issueIds)
      .flatMap((g) => g.issues)
      .map((i) => ({
        id: i.id,
        question: questionOf(review, i),
        quotes: i.evidence
          .filter((e) => e.found !== false)
          .map((e) => ({
            where: where(e.sectionId),
            ...(e.quote.length < 30 ? { quote: around(review, e), mark: e.quote } : { quote: e.quote }),
          })),
        values: valuesOf(i),
        ...(c.responses[i.id] ? { answer: answer(c.responses[i.id]) } : {}),
        ...(invented ? { invented: invented(i) } : {}),
      })),
  };
}
// "[●]" or "9.4" says little alone, so a very short quote is shown with the words around it.
function around(review: Review, e: Issue["evidence"][number]): string {
  const text = review.result.doc.paragraphs[e.paraIdx]?.text ?? e.quote;
  const at = text.indexOf(e.quote);
  if (at < 0) return e.quote;
  const from = at < 90 ? 0 : text.indexOf(" ", at - 80) + 1;
  const end = at + e.quote.length + 90;
  const to = end >= text.length ? text.length : text.lastIndexOf(" ", end);
  return `${from > 0 ? "… " : ""}${text.slice(from, to)}${to < text.length ? " …" : ""}`;
}

// Records the fund's answers. One already given is kept, so nobody can change it later with the link.
export function recordAnswers(review: Review, checklistId: string, name: string, answers: Record<string, FundAnswer>) {
  const who = name.trim().slice(0, 100);
  if (!who) throw new ActionError("Enter your name, so the team knows who answered.");
  const events: AuditEvent[] = [];
  let r = review;
  for (const [issueId, a] of Object.entries(answers)) {
    if (r.checklists.find((x) => x.id === checklistId)?.responses[issueId]) continue;
    const value = a.value ? String(a.value).slice(0, 200) : undefined;
    const step = applyAction(r, `${who} (the fund, by link)`, {
      type: "record-response",
      checklistId,
      issueId,
      outcome: a.outcome === "not-applicable" ? "not-applicable" : "resolved",
      note: (String(a.note ?? "").trim() || (value ? `${value} is right.` : "")).slice(0, 2000),
      ...(value ? { value } : {}),
    });
    r = step.review;
    events.push(...step.events);
  }
  if (events.length === 0) throw new ActionError("There is no new answer to send.");
  return { review: r, events };
}
