// Small text rules the screens share: what to do next on a document, and how to show a finding
// without saying the same thing twice. No decisions are made here (see workflow.ts).
import type { Issue, ReviewSummary } from "../types";

export type ReviewTab = "findings" | "checklist" | "paths" | "audit";

// The one next step for a document, and the tab where it happens.
export function nextStep(s: Pick<ReviewSummary, "counts" | "checklist">): { label: string; tab: ReviewTab } {
  const n = s.counts.undecided;
  if (n > 0) return { label: `Decide ${n} finding${n === 1 ? "" : "s"}`, tab: "findings" };
  const c = s.checklist;
  if (c?.status === "draft") return { label: `Approve checklist C-${c.number}`, tab: "checklist" };
  if (c?.status === "approved") return { label: `Send checklist C-${c.number}`, tab: "checklist" };
  if (c?.status === "sent") return { label: "Record the fund's answers", tab: "checklist" };
  return { label: "Open the record", tab: "findings" };
}

// "acme-side-letter_v2.docx" -> "Acme side letter v2"
export function readableName(fileName: string): string {
  const s = fileName
    .replace(/\.(docx|pdf|txt|md)$/i, "")
    .replace(/[\s_-]+/g, " ")
    .trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : fileName;
}

// The finding's explanation without the sentences its question to the fund repeats word for word.
export function leadText(i: Pick<Issue, "description">, ask: string): string {
  const kept = i.description.split(/(?<=\.)\s+(?=[A-Z"“])/).filter((s) => !ask.startsWith(s.replace(/\.$/, "")));
  return kept.join(" ");
}

const BEFORE = 110; // characters kept before and after a short quote inside a very long sentence
const AFTER = 140;

// A short quote ("Annex C", "9.4") means little on its own: this returns the sentence around it, cut
// in three so the quote can be marked. Long sentences are shortened at a word, with an ellipsis.
export function excerpt(text: string, quote: string): { before: string; quote: string; after: string } {
  const at = text.indexOf(quote);
  if (at < 0) return { before: "", quote, after: "" };
  const end = at + quote.length;
  let from = 0;
  let to = text.length;
  for (const m of text.matchAll(/[.;:]\s+(?=[A-Z("“[])/g)) {
    // "U.S. dollars" and "No. 4" do not end a sentence.
    if (/(?:\b[A-Z]|\bNo|\bInc)\.$/.test(text.slice(Math.max(0, m.index - 3), m.index + 1))) continue;
    if (m.index + 1 <= at) from = m.index + m[0].length;
    else if (m.index + 1 >= end) {
      to = m.index + 1;
      break;
    }
  }
  let before = text.slice(from, at);
  let after = text.slice(end, to);
  if (before.length > BEFORE) before = `… ${before.slice(before.indexOf(" ", before.length - BEFORE) + 1)}`;
  if (after.length > AFTER) after = `${after.slice(0, after.lastIndexOf(" ", AFTER))} …`;
  return { before, quote, after };
}
