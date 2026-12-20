import type { IssueStatus, Readiness, Severity, Basis } from "@core/types";

export const SEVERITY_TEXT: Record<Severity, string> = {
  S1: "S1 Blocks digitization",
  S2: "S2 Proceed with conditions",
  S3: "S3 Note only",
};
export const BASIS_TEXT: Record<Basis, string> = { A: "A Literal", B: "B Needs interpretation", C: "C Early signal" };
export const READINESS_TEXT: Record<Readiness, string> = {
  blocked: "Blocked",
  conditional: "Ready with conditions",
  ready: "Ready to digitize",
};
export const STATUS_TEXT: Record<IssueStatus, string> = {
  open: "Open",
  "on-checklist": "On draft checklist",
  "sent-to-fund": "Sent to fund",
  "fund-resolved": "Fund resolved",
  "fund-not-applicable": "Fund: no change needed",
  dismissed: "Dismissed",
};

export const Sev = ({ s, long }: { s: Severity; long?: boolean }) => (
  <span className={`badge sev-${s}`} title={SEVERITY_TEXT[s]}>
    {long ? SEVERITY_TEXT[s] : s}
  </span>
);
export const BasisBadge = ({ b }: { b: Basis }) => (
  <span className="badge basis" title={BASIS_TEXT[b]}>
    {BASIS_TEXT[b]}
  </span>
);
export const ReadyBadge = ({ r }: { r: Readiness }) => <span className={`badge ready-${r}`}>{READINESS_TEXT[r]}</span>;
export const StatusBadge = ({ s }: { s: IssueStatus }) => <span className={`badge st-${s}`}>{STATUS_TEXT[s]}</span>;
