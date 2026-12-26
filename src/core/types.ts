// Core data model shared by the parser, the checks, the UI and the evaluation.
import type { RawAiIssue, RawAiReading } from "./checks/ai-layer";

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
  picturePages?: number[]; // PDF pages that hold a picture and no text (scans)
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
  | "missing-text"
  | "outdated-limit"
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
  | "accepted" // S2 only: a named person lets it go ahead and wrote down the condition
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
  item?: string; // AI layer only: the checklist item the model put it under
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
  // marked, and cannot go to the fund until a person has checked it.
  needsReview?: boolean;
}

// What the AI read for one item of the checklist, also where it finds nothing wrong: the words it relied on,
// what it held against what, and what it took for granted.
export interface ItemReading {
  item: string;
  subject: string;
  verdict: "fine" | "problem" | "not-found"; // not-found: the document says nothing about it
  quotes: Evidence[]; // checked by code; found: false = not in the document, so it proves nothing
  why: string;
  assumes: string; // "" = nothing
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
  readings?: ItemReading[]; // missing: the AI has not read it, or read it before its evidence was kept
  paths?: InvestorPath[]; // investor path simulation; empty when there is no questionnaire
}

// "ok" is the only status in which the AI has read the document. Every other one that follows a request
// for AI is shown as "not read", never as "nothing found" (see src/core/review/ai-reading.ts).
export interface AiRunInfo {
  status:
    | "not-run" // nobody asked for it, or a person decided to go on without it
    | "running"
    | "ok"
    | "error" // it failed or stopped before it finished
    | "skipped-no-key"
    | "skipped-limit" // today's AI readings were used up
    | "skipped-size" // the document is longer than the AI accepts
    | "skipped-same"; // the same text is being read in another review right now
  // "file" = the saved result of a sample (samples/demo), "model" = a live model read the file.
  // Missing on reviews saved before this field existed; those always used a model.
  source?: "model" | "file";
  model?: string;
  message?: string;
  partial?: string; // the answer stopped early: what is missing from it
  proposed?: number; // issues the model proposed
  kept?: number; // issues that passed quote verification
  droppedUnverified?: number; // older reviews only: issues dropped because their quotes were not found
  needsReview?: number; // issues kept but marked because a quote was not found
  requestedAt?: string;
  startedAt?: string; // when the model was called; missing while the request waits to start
  finishedAt?: string;
  tokens?: { input: number; output: number }; // what the reading used, as the provider reported it
  reusedFrom?: { reviewId: string; readAt: string }; // the same text had already been read: no new run
  sameAs?: string; // skipped-same: the review in which it is being read
}

// Bookkeeping for the AI reading of one review. The daily limit counts `runs` over all reviews, and a
// finished reading with the same `key` is reused instead of paying for a second one.
export interface AiJob {
  key: string; // fingerprint of the text, the instructions and the model
  runs: string[]; // when each run that counts towards the daily limit was requested
  lastAt: string; // the newest of them
  raw?: RawAiIssue[]; // what the model answered, before the quote check and the merge with rule findings
  rawReadings?: RawAiReading[];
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
  value?: string; // of two values that differ, the one the fund says is right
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
  link?: string; // the secret part of the address of the page where the fund answers, made on approval
  responses: Record<string, FundResponse>;
}

// One answer of the fund, checked against the corrected file (see src/core/review/answers.ts).
//   settled: the app no longer finds the problem, or finds the value the fund gave.
//   no-change: the fund said no change is needed, and nothing about it blocks the form.
//   back: it is still open, so the Legal team has to look again.
export interface AnswerCheck {
  issueId: string; // in the earlier version
  title: string;
  answer: string;
  result: "settled" | "no-change" | "back";
  why: string;
  findingId?: string; // the finding in this version that came back
}
export interface AnswerReport {
  reviewId: string; // the earlier version, with the questions and the answers
  fileName: string;
  checks: AnswerCheck[];
  keptAside: number; // findings the Legal team had set aside before, unchanged in this version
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

// What a person put their name to: one section of one version of the document, or the whole package.
// The name is typed, not proven, because the app has no sign-in (the review page says so).
export interface Signature {
  // "read" = read while a blocking finding was still open. It saves a second full reading when the fund
  // sends a corrected file, but it does not open the gate.
  kind: "signed" | "read";
  by: string;
  at: string;
  statement: string; // the sentence they put their name to
  textKey: string; // identifies exactly the words they read
  checklist: string; // version of the 26-item list
  checks: string; // which rules and which AI had looked at the document by then
  open: string[]; // findings on it that were open at that moment
  settled: string[]; // findings on it that somebody had closed, so a signer cannot say they were not told
  notChecked: string[]; // items of the list that the app had not checked
  asked: "all" | "changes"; // what the app asked them to read
  keptFrom?: { reviewId: string; fileName: string }; // carried over from an earlier version
}

export interface ItemCheck {
  by: string;
  at: string;
  note?: string;
}

// What to read again in a section that had been read in the version before.
export interface Reread {
  by: string; // who put their name to it then
  all: boolean; // the whole section, not only the marked sentences
  reasons: string[]; // why the signature did not stay
  marks: { paraIdx: number; changed: boolean; why: string; words?: string }[]; // words = the sentence to read, when it is not the whole paragraph
  removed: string[]; // paragraphs that are gone
}

export interface SignOff {
  sections: Record<string, Signature>; // by section id
  package?: Signature;
  items: Record<string, ItemCheck>; // items a person checked, by item id
  basedOn?: { reviewId: string; fileName: string; createdAt: string }; // the version read before this one
  reread: Record<string, Reread>; // by section id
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
  questions?: Record<string, string>; // a question for the fund in a person's own words, by issue id
  answers?: AnswerReport; // on a corrected file: the fund's answers checked against it
  // AI findings whose quote was not found, after a person checked them against the document.
  quoteChecks?: Record<string, { by: string; at: string; note: string }>;
  signOff: SignOff;
  // Set on the closed-loop demo review (invented fund answers). There is at most one: loading the
  // demo again replaces it in place (see src/server/demo.ts).
  demo?: "closed-loop-round-1";
  aiJob?: AiJob; // server only: never sent to the browser
  rev?: number; // goes up by one with every save, so two changes at once cannot overwrite each other
  audit: AuditEvent[];
}

// Where the gate to digitization stands (see src/core/signoff/state.ts).
//   blocked: a blocking finding is open. unread: the AI reading that was asked for has not been done.
//   to-sign: nothing blocks it, but somebody still has to read, sign or settle something.
//   conditional / ready: the gate is open, with or without conditions that a person wrote down.
export type Readiness = "blocked" | "unread" | "to-sign" | "conditional" | "ready";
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
  aiUnread: "running" | "not-read" | null; // null = read, or not asked for
  aiLeftOut?: boolean; // whoever added it chose to leave the AI out
  correctedFile: CorrectedFile;
  newerId?: string; // the newest later version of this contract
  counts: {
    S1: number;
    S2: number;
    S3: number;
    openS1: number;
    openS2: number;
    conditions: number; // findings that go ahead with a written condition
    withFund: number;
    undecided: number; // findings nobody has decided on yet
    total: number;
  };
  sections: { signed: number; total: number; left: number }; // left = a person has something to do there now
  packageSigned: boolean | null; // null = no signature for the whole package is asked for
  gate: string[]; // what keeps the gate closed, in words; empty when it is open
  // The checklist that needs the next step (a draft, then one to send, then one waiting for the
  // fund), otherwise the newest one.
  checklist: { number: number; status: ChecklistStatus; answered: number; total: number } | null;
}
