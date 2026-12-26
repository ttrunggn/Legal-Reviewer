// Small text rules the screens share: what to do next on a document, and how to show a finding
// without saying the same thing twice. No decisions are made here (see workflow.ts).
import type { Issue, ReviewSummary } from "../types";

export type ReviewTab = "sections" | "package" | "checklist" | "paths" | "audit";
type Where = Pick<ReviewSummary, "counts" | "checklist" | "sections" | "packageSigned" | "correctedFile" | "aiUnread">;

// Where a contract is on its way to the form:
//   legal: the Legal team decides what to ask. fund: the fund answers, then corrects its file.
//   sign: nothing is open, and people read and sign. form: the form can be built.
//   earlier: the fund has sent a newer file, and the work goes on there.
export type Stage = "legal" | "fund" | "sign" | "form" | "earlier";
export function stageOf(s: Where & Pick<ReviewSummary, "gate">): Stage {
  if (s.correctedFile === "received") return "earlier";
  if (s.gate.length === 0) return "form";
  const c = s.checklist;
  if (s.counts.undecided > 0 || c?.status === "draft" || c?.status === "approved") return "legal";
  if (c?.status === "sent" || s.correctedFile === "waiting") return "fund";
  return "sign";
}

// The one next step for a contract, and where on its page it is. The Legal team comes first: reading and
// signing off wait until nothing is open. `waits` = nothing to do until the fund answers.
export function nextStep(s: Where): { label: string; tab: ReviewTab | "main"; waits?: boolean } {
  const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const c = s.checklist;
  if (s.correctedFile === "received") return { label: "See what was decided", tab: "main" };
  if (s.counts.undecided > 0) return { label: `Check ${many(s.counts.undecided, "problem")}`, tab: "main" };
  if (c?.status === "draft") return { label: "Approve the questions", tab: "main" };
  if (c?.status === "approved") return { label: "Send the questions", tab: "checklist" };
  if (c?.status === "sent") return { label: "See the fund's answers", tab: "main", waits: true };
  if (s.correctedFile === "waiting") return { label: "See the fund's answers", tab: "main", waits: true };
  if (s.sections.left > 0) return { label: `Read and sign ${many(s.sections.left, "section")}`, tab: "sections" };
  if (s.aiUnread === "not-read") return { label: "Decide on the AI reading", tab: "sections" };
  if (s.packageSigned === false) return { label: "Check and sign the whole contract", tab: "package" };
  return { label: "See what was decided", tab: "main" };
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
