// The words used for every label, in one place. The short codes (S1, A...) come from the
// Regulation-to-Eval method and are explained on the Governance page; on the review screens the
// plain words come first and the code is kept in the "found by" line of each finding.
import type { Basis, ChecklistStatus, FactConcept, IssueStatus, ReviewSummary, Severity } from "@core/types";

export const SEVERITY_TEXT: Record<Severity, string> = {
  S1: "Blocks digitization",
  S2: "Needs a condition",
  S3: "Note only",
};
export const SEVERITY_GROUP: Record<Severity, string> = {
  S1: "Blocks digitization",
  S2: "Can go ahead with a condition",
  S3: "Notes only",
};
export const BASIS_TEXT: Record<Basis, string> = {
  A: "plain from the text",
  B: "depends on what the parties meant",
  C: "early warning",
};
export const STATUS_TEXT: Record<IssueStatus, string> = {
  open: "Open",
  "on-checklist": "On draft checklist",
  "sent-to-fund": "Sent to fund",
  "fund-resolved": "Fund resolved",
  "fund-not-applicable": "Fund: no change needed",
  dismissed: "Dismissed",
};
export const CHECKLIST_TEXT: Record<ChecklistStatus, string> = {
  draft: "Draft (not approved)",
  approved: "Approved, ready to send",
  sent: "Sent, waiting for the fund",
  answered: "All items answered",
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

// Where the document stands, in one line. A file whose errors the fund has only promised to correct
// is not ready, even when every question has been answered.
export function Headline({ s }: { s: ReviewSummary }) {
  return (
    <span className={`headline ${s.readiness !== "blocked" && s.correctedFile !== "not-needed" ? "with-fund" : s.readiness}`}>
      {s.readiness === "blocked"
        ? `Blocked by ${plural(s.counts.openS1, "finding")}`
        : s.correctedFile === "waiting"
          ? "Waiting for the corrected file"
          : s.correctedFile === "received"
            ? "Corrected file received"
            : s.readiness === "conditional"
              ? `Ready with conditions: ${s.counts.openS2} open`
              : "Ready to digitize"}
    </span>
  );
}

// One cell for each finding that blocks digitization, filled as it is cleared.
export function BlockerBar({ s }: { s: ReviewSummary }) {
  if (s.blockers.length === 0) return null;
  const cleared = s.blockers.length - s.counts.openS1;
  return (
    <span className="bar" role="img" aria-label={`${cleared} of ${plural(s.blockers.length, "blocking finding")} cleared`}>
      {s.blockers.map((b, n) => (
        <i key={n} className={b} title={STATUS_TEXT[b]} />
      ))}
    </span>
  );
}
