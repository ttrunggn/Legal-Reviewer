// The words used for every label, in one place. The short codes (S1, A...) stay in the code and the
// documentation (docs/GOVERNANCE.md); the screens show only these words.
import type { Basis, ChecklistStatus, FactConcept, IssueStatus, ReviewSummary, Severity } from "@core/types";

export const SEVERITY_TEXT: Record<Severity, string> = {
  S1: "Must be settled first",
  S2: "Settle it or add a condition",
  S3: "Small note",
};
export const SEVERITY_GROUP: Record<Severity, string> = {
  S1: "Must be settled first",
  S2: "Can go ahead with a condition",
  S3: "Small notes",
};
export const BASIS_TEXT: Record<Basis, string> = {
  A: "plain from the text",
  B: "depends on what the parties meant",
  C: "early warning",
};
export const STATUS_TEXT: Record<IssueStatus, string> = {
  open: "Not decided",
  "on-checklist": "Will be asked",
  "sent-to-fund": "Asked",
  "fund-resolved": "The fund corrected it",
  "fund-not-applicable": "The fund says no change",
  dismissed: "Not a problem",
  accepted: "Goes ahead with a condition",
};
export const CHECKLIST_TEXT: Record<ChecklistStatus, string> = {
  draft: "The Legal team has not approved it yet",
  approved: "Approved, ready to send",
  sent: "Waiting for the fund",
  answered: "The fund has answered",
};
export const FACT_TEXT: Record<FactConcept, string> = {
  "minimum-commitment": "Minimum commitment",
  "final-closing-date": "Final closing date",
  "management-fee": "Management fee",
  "governing-law": "Governing law",
  "drawdown-notice-days": "Drawdown notice",
  "fiscal-year-end": "Fiscal year end",
};

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export const Sev = ({ s }: { s: Severity }) => (
  <span className={`pill sev-${s}`} title={`Severity ${s}`}>
    {SEVERITY_TEXT[s]}
  </span>
);
export const StatusBadge = ({ s }: { s: IssueStatus }) => <span className={`pill st-${s}`}>{STATUS_TEXT[s]}</span>;

// Where the document stands, in one line. It says ready only when the gate is open: a file whose errors
// the fund has only promised to correct is not, even when every question has been answered.
export function headlineOf(s: ReviewSummary): { text: string; tone: string } {
  const c = s.counts;
  if (s.readiness === "blocked") return { text: `${plural(c.openS1, "problem")} to settle first`, tone: "blocked" };
  if (s.correctedFile === "waiting") return { text: "Waiting for the corrected file", tone: "with-fund" };
  if (s.correctedFile === "received") return { text: "Corrected file received", tone: "with-fund" };
  if (s.readiness === "unread")
    return { text: s.aiUnread === "running" ? "The AI is still reading" : "Not read by the AI yet", tone: "unread" };
  if (s.readiness === "conditional") return { text: `Ready, with ${plural(c.conditions, "condition")}`, tone: "conditional" };
  if (s.readiness === "ready") return { text: "The form can be built", tone: "ready" };
  if (s.sections.signed < s.sections.total)
    return { text: `${plural(s.sections.total - s.sections.signed, "section")} to sign`, tone: "to-sign" };
  if (c.openS2 > 0) return { text: `${plural(c.openS2, "problem")} without an answer`, tone: "to-sign" };
  return { text: "The whole contract is not signed", tone: "to-sign" };
}
export function Headline({ s }: { s: ReviewSummary }) {
  const h = headlineOf(s);
  return <span className={`headline ${h.tone}`}>{h.text}</span>;
}
