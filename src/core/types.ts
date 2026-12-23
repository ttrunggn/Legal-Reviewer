// Core data model shared by the parser, the checks, the UI and the evaluation.

export type SectionKind = "article" | "section" | "annex" | "exhibit" | "schedule" | "appendix" | "part";

export interface Paragraph {
  idx: number; // position in the document (0-based)
  text: string;
  sectionId: string | null; // innermost section containing this paragraph
  isHeading: boolean;
}

export interface Section {
  id: string; // canonical id, e.g. "2.1", "Article 2", "Annex A", "Annex A / Part C"
  kind: SectionKind;
  number: string; // "2.1", "2", "A", "C"
  label: string; // as written, e.g. "Section 2.1", "ARTICLE II", "PART C"
  title: string;
  paraIdx: number; // paragraph where the section starts
  parentId: string | null;
}

export interface DefinedTerm {
  term: string;
  paraIdx: number;
  sectionId: string | null;
  definition: string; // the sentence that defines it
  style: "means" | "parenthetical" | "refers";
}

export interface CrossRef {
  kind: SectionKind;
  raw: string; // text as written, e.g. "Section 4.1(h)"
  target: string; // number or letter, e.g. "4.1", "C"
  subclause: string | null; // e.g. "h"
  paraIdx: number;
}

// A business fact extracted from the text and anchored to the clause it came from,
// e.g. { concept: "minimum-commitment", value: "$1,000,000" } in Section 2.2.
export type FactConcept =
  "minimum-commitment" | "final-closing-date" | "management-fee" | "governing-law" | "drawdown-notice-days" | "fiscal-year-end";

export interface Fact {
  concept: FactConcept;
  value: string; // as written
  normalized: string; // comparable form, e.g. "1000000", "2027-03-31", "delaware"
  paraIdx: number;
  sectionId: string | null;
  quote: string; // the sentence the fact was read from
}

// Fields an online form will need: check boxes and blanks to fill in.
export interface FormElement {
  kind: "checkbox" | "blank";
  label: string;
  paraIdx: number;
  sectionId: string | null;
}

export type DocType = "subscription-agreement" | "side-letter" | "generic";

export interface DocModel {
  id: string;
  name: string;
  format: "docx" | "pdf" | "txt";
  docType: DocType;
  uploadedAt: string;
  paragraphs: Paragraph[];
  sections: Section[];
  definitions: DefinedTerm[];
  crossRefs: CrossRef[];
  facts: Fact[];
  formElements: FormElement[];
  warnings: string[]; // parser warnings shown to the reviewer
}

// Issue categories. Each check emits one of these.
export type IssueCategory =
  | "typo"
  | "undefined-term"
  | "unused-definition"
  | "duplicate-definition"
  | "defined-term-case"
  | "broken-reference"
  | "missing-attachment"
  | "numbering"
  | "placeholder"
  | "amount-mismatch"
  | "inconsistency"
  | "ambiguity"
  | "logic"
  | "embedded-instruction"
  | "missing-component"
  | "other";

// Regulation-to-Eval labels (Ethan's framework).
// Basis: what a finding lets you conclude.
//   A = literal / textual: verifiable from the words alone (fix can be proposed, applied only after approval)
//   B = needs interpretation: the right answer depends on the parties' intent (goes to counsel)
//   C = early signal: wording that may cause trouble later (reviewer decides)
export type Basis = "A" | "B" | "C";
// Severity: what to do about it.
//   S1 = blocks digitization, S2 = digitize with conditions, S3 = note only
export type Severity = "S1" | "S2" | "S3";

export type Layer = "rule" | "ai";

// Who on the fund side can answer it. "auto-fix" = an exact correction is proposed; "reviewer" = the
// fund can answer directly; "counsel" = needs the fund's legal counsel. Anduin never applies a change itself.
export type Resolution = "auto-fix" | "reviewer" | "counsel";

// Where a finding stands. Anduin does not edit the fund's documents, so a finding is closed only
// when the fund answers it (or a reviewer dismisses it with a reason).
export type IssueStatus =
  | "open" // not decided yet
  | "on-checklist" // a reviewer put it on a draft checklist for the fund
  | "sent-to-fund" // the checklist holding it was sent; waiting for the fund
  | "fund-resolved" // the fund supplied, clarified or corrected it
  | "fund-not-applicable" // the fund explained why no change is needed
  | "dismissed"; // a reviewer decided it is not an issue (reason recorded)

// The three groups of the fund checklist.
export type ChecklistGroup = "add" | "clarify" | "correct";

export interface Evidence {
  paraIdx: number;
  sectionId: string | null;
  quote: string; // exact text from the document; for an unverified AI quote, the model's text
  found?: boolean; // false = the quote could not be found in the document (AI layer only)
}

export interface Issue {
  id: string;
  docId: string;
  layer: Layer;
  ruleId: string; // e.g. "R-XREF", "AI"
  category: IssueCategory;
  basis: Basis;
  severity: Severity;
  resolution: Resolution;
  title: string;
  description: string;
  evidence: Evidence[]; // at least one; every quote is verified against the document
  suggestion: string;
  fix?: { paraIdx: number; find: string; replace: string }; // only for literal, mechanical fixes
  confidence: number; // 0..1
  counselQuestion?: string;
  // AI layer only: at least one quote could not be found in the document. The finding is kept,
  // marked "needs human review", and cannot go to the fund until a person has checked it.
  needsReview?: boolean;
}

// One simulated investor walking through the questionnaire (subscription pack).
export interface PathStep {
  action: "complete" | "skip" | "go-to" | "sign" | "stop";
  target: string; // "Part B", "Question 4", "signature page"
  title?: string; // heading of the target, e.g. "ENTITY INVESTORS"
  exists: boolean;
  problem?: string;
  paraIdx: number; // the instruction that sent the investor here
}
export interface InvestorPath {
  persona: string; // "Individual", "Entity, benefit plan investor: Yes"
  investorType: string;
  answers: Record<string, "Yes" | "No">;
  steps: PathStep[];
  amlListed: boolean;
  taxFormReferenced: boolean;
  problems: string[];
}

export interface AnalysisResult {
  doc: DocModel;
  issues: Issue[];
  ai: AiRunInfo;
  checkPacks: string[]; // which check packs ran, e.g. ["core", "subscription"]
  paths?: InvestorPath[]; // investor path simulation; empty when there is no questionnaire
}

export interface AiRunInfo {
  status: "skipped-no-key" | "ok" | "error" | "not-run";
  // "file" = findings read from a file written in advance (AI_PROVIDER=file), not a live model.
  // Missing on reviews saved before this field existed; those always used a model.
  source?: "model" | "file";
  model?: string;
  message?: string;
  proposed?: number; // issues the model proposed
  kept?: number; // issues that passed quote verification
  droppedUnverified?: number; // older reviews only: issues dropped because their quotes were not found
  needsReview?: number; // issues kept but marked "needs human review" because a quote was not found
}

// ---------------------------------------------------------------------------------------------
// Review workflow: what people decide about the findings. The checks only propose; every status
// below is set by a named person, and every change is written to the audit trail.

export interface Decision {
  status: IssueStatus;
  by: string;
  at: string; // ISO time
  note?: string;
  checklistId?: string;
}

export type ChecklistStatus = "draft" | "approved" | "sent" | "answered";

export interface FundResponse {
  outcome: "resolved" | "not-applicable"; // resolved = fund supplied, clarified or corrected it
  note: string;
  by: string; // who recorded the fund's answer
  at: string;
}

// A list of items sent back to the fund to add, clarify or correct before digitization.
// A review can have several (a second round after the fund answers the first).
export interface FundChecklist {
  id: string;
  number: number; // C-1, C-2, ... within a review
  issueIds: string[];
  status: ChecklistStatus;
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
  sentAt?: string;
  responses: Record<string, FundResponse>;
}

export interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  issueId?: string;
  checklistId?: string;
  detail: string;
}

export interface Review {
  schemaVersion: number; // see src/core/review/migrate.ts
  id: string;
  createdAt: string;
  createdBy: string;
  fileName: string;
  result: AnalysisResult;
  decisions: Record<string, Decision>; // by issue id; no entry = open
  checklists: FundChecklist[];
  // AI findings whose quote was not found, after a person checked them against the document.
  quoteChecks?: Record<string, { by: string; at: string; note: string }>;
  // Set on the closed-loop demo review (invented fund answers). There is at most one: loading the
  // demo again replaces it in place (see src/server/demo.ts).
  demo?: "closed-loop-round-1";
  audit: AuditEvent[];
}

export type Readiness = "blocked" | "conditional" | "ready";
// Whether this file still needs the fund's corrections: a fund that answers "resolved" has not
// changed the file already reviewed. "received" means a newer version has been reviewed since.
export type CorrectedFile = "not-needed" | "waiting" | "received";

export interface ReviewSummary {
  id: string;
  createdAt: string;
  createdBy: string;
  fileName: string;
  title: string; // the fund's name as the document states it, otherwise a readable file name
  docType: string;
  readiness: Readiness;
  correctedFile: CorrectedFile;
  counts: {
    S1: number;
    S2: number;
    S3: number;
    openS1: number;
    openS2: number;
    withFund: number;
    undecided: number; // findings nobody has decided on yet
    total: number;
  };
  blockers: IssueStatus[]; // where each S1 finding stands, in document order of the findings list
  // The checklist that needs the next step (a draft, then one to send, then one waiting for the
  // fund), otherwise the newest one.
  checklist: { number: number; status: ChecklistStatus; answered: number; total: number } | null;
}
