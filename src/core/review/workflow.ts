// Pure functions over a Review: checklist groups, readiness, and the actions people can take.
// The server applies actions here, so the rules and the audit trail are the same whatever store is used.
//
// Flow (agreed with Ethan): a finding is either dismissed by a reviewer (with a reason) or added to a
// checklist for the fund. A checklist is drafted, approved by a person, exported, sent by a person,
// and then the fund's answer is recorded item by item. Anduin never edits the fund's documents, so a
// finding counts as done only when the fund has answered it.
import type {
  AuditEvent,
  ChecklistGroup,
  FundChecklist,
  Issue,
  IssueCategory,
  IssueStatus,
  Readiness,
  Review,
  ReviewSummary,
} from "../types";
import { fundNameOf } from "../parse/fund";
import { readableName } from "./present";
import { correctedFile } from "./versions";

export const RESOLVED: IssueStatus[] = ["fund-resolved", "fund-not-applicable", "dismissed"];

// Which part of the checklist a finding belongs to.
const GROUP: Record<IssueCategory, ChecklistGroup> = {
  "missing-attachment": "add",
  placeholder: "add",
  "missing-component": "add",
  inconsistency: "clarify",
  "amount-mismatch": "clarify",
  "duplicate-definition": "clarify",
  logic: "clarify",
  ambiguity: "clarify",
  "embedded-instruction": "clarify",
  typo: "correct",
  "undefined-term": "correct",
  "unused-definition": "correct",
  "defined-term-case": "correct",
  "broken-reference": "correct",
  numbering: "correct",
  other: "clarify",
};
export const GROUP_TITLE: Record<ChecklistGroup, string> = {
  add: "To add or complete",
  clarify: "To clarify (may need your legal counsel)",
  correct: "To correct",
};
export const GROUP_ORDER: ChecklistGroup[] = ["add", "clarify", "correct"];

export const groupOf = (i: Issue): ChecklistGroup => GROUP[i.category] ?? "clarify";

// What the fund is asked to do for one item, in plain words.
export function fundAction(i: Issue): string {
  if (i.category === "embedded-instruction")
    return "This text is addressed to automated tools rather than to the parties. Please confirm where it came from and remove it.";
  if (i.fix) return `Please replace "${i.fix.find}" with "${i.fix.replace}", or tell us the intended wording.`;
  if (groupOf(i) === "clarify") return i.counselQuestion || i.suggestion;
  return i.suggestion;
}

const SEV_RANK = { S1: 0, S2: 1, S3: 2 } as const;
// Items of a checklist grouped (add, clarify, correct), S1 first within each group.
export function groupedItems(review: Review, issueIds: string[]): { group: ChecklistGroup; issues: Issue[] }[] {
  const issues = issueIds.map((id) => review.result.issues.find((i) => i.id === id)).filter((i): i is Issue => !!i);
  return GROUP_ORDER.map((group) => ({
    group,
    issues: issues.filter((i) => groupOf(i) === group).sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]),
  })).filter((g) => g.issues.length > 0);
}

export function statusOf(review: Review, issueId: string): IssueStatus {
  return review.decisions[issueId]?.status ?? "open";
}

export function isResolved(review: Review, issueId: string) {
  return RESOLVED.includes(statusOf(review, issueId));
}

// Readiness gate: any unresolved S1 blocks digitization. Unresolved S2 means the document can go
// ahead only with conditions noted. S3 never blocks. "On checklist" and "sent to fund" are unresolved.
export function readiness(review: Review): Readiness {
  const open = review.result.issues.filter((i) => !isResolved(review, i.id));
  if (open.some((i) => i.severity === "S1")) return "blocked";
  if (open.some((i) => i.severity === "S2")) return "conditional";
  return "ready";
}

// `all` holds the saved reviews, to see whether the fund has sent a newer version of this document.
export function summarize(review: Review, all: Review[] = []): ReviewSummary {
  const issues = review.result.issues;
  const open = (s: string) => issues.filter((i) => i.severity === s && !isResolved(review, i.id)).length;
  const lists = review.checklists;
  const current =
    lists.find((c) => c.status === "draft") ??
    lists.find((c) => c.status === "approved") ??
    lists.find((c) => c.status === "sent") ??
    lists[lists.length - 1];
  return {
    id: review.id,
    createdAt: review.createdAt,
    createdBy: review.createdBy,
    fileName: review.fileName,
    title: fundNameOf(review.result.doc) ?? readableName(review.fileName),
    docType: review.result.doc.docType,
    readiness: readiness(review),
    correctedFile: correctedFile(review, all),
    counts: {
      S1: issues.filter((i) => i.severity === "S1").length,
      S2: issues.filter((i) => i.severity === "S2").length,
      S3: issues.filter((i) => i.severity === "S3").length,
      openS1: open("S1"),
      openS2: open("S2"),
      withFund: issues.filter((i) => statusOf(review, i.id) === "sent-to-fund").length,
      undecided: issues.filter((i) => statusOf(review, i.id) === "open").length,
      total: issues.length,
    },
    blockers: issues.filter((i) => i.severity === "S1").map((i) => statusOf(review, i.id)),
    checklist: current
      ? {
          number: current.number,
          status: current.status,
          answered: Object.keys(current.responses).length,
          total: current.issueIds.length,
        }
      : null,
  };
}

// Findings a person still has to look at before they can go to the fund.
export const needsHumanReview = (review: Review, i: Issue) => !!i.needsReview && !review.quoteChecks?.[i.id];

export type ReviewAction =
  | { type: "add-to-checklist"; issueIds: string[] }
  | { type: "remove-from-checklist"; checklistId: string; issueId: string }
  | { type: "dismiss"; issueId: string; note: string }
  | { type: "check-quote"; issueId: string; note: string }
  | { type: "reopen"; issueId: string; note?: string }
  | { type: "approve-checklist"; checklistId: string }
  | { type: "mark-sent"; checklistId: string }
  | { type: "record-response"; checklistId: string; issueId: string; outcome: "resolved" | "not-applicable"; note: string };

export class ActionError extends Error {}

const now = () => new Date().toISOString();

function issueOrThrow(review: Review, id: string): Issue {
  const issue = review.result.issues.find((i) => i.id === id);
  if (!issue) throw new ActionError("Unknown finding.");
  return issue;
}
function checklistOrThrow(review: Review, id: string): FundChecklist {
  const c = review.checklists.find((x) => x.id === id);
  if (!c) throw new ActionError("Unknown checklist.");
  return c;
}
const label = (i: Issue) => `${i.severity} ${i.title}`;

// Applies one action by a named person. Returns the changed review and the audit events to append.
// Throws ActionError when the action is not allowed in the current state.
export function applyAction(input: Review, actor: string, action: ReviewAction): { review: Review; events: AuditEvent[] } {
  if (!actor.trim()) throw new ActionError("Enter your name first; every decision is recorded with who made it.");
  const review: Review = structuredClone(input);
  const events: AuditEvent[] = [];
  const log = (a: string, detail: string, extra: Partial<AuditEvent> = {}) =>
    events.push({ id: crypto.randomUUID(), at: now(), actor, action: a, detail, ...extra });

  switch (action.type) {
    case "add-to-checklist": {
      const ids = Array.from(new Set(action.issueIds));
      if (ids.length === 0) throw new ActionError("Pick at least one finding.");
      for (const id of ids) {
        const issue = issueOrThrow(review, id);
        if (statusOf(review, id) !== "open") throw new ActionError("Only open findings can be added to a checklist.");
        if (issue.needsReview && !review.quoteChecks?.[id])
          throw new ActionError(
            `"${issue.title}" needs human review: its quote was not found in the document. Check it against the document first, or dismiss it.`,
          );
      }
      // Items go to the current draft; a new draft is started when there is none.
      let c = review.checklists.find((x) => x.status === "draft");
      if (!c) {
        c = {
          id: crypto.randomUUID(),
          number: review.checklists.length + 1,
          issueIds: [],
          status: "draft",
          createdBy: actor,
          createdAt: now(),
          responses: {},
        };
        review.checklists.push(c);
        log("checklist-drafted", `Started draft checklist C-${c.number} for the fund.`, { checklistId: c.id });
      }
      for (const id of ids) {
        c.issueIds.push(id);
        review.decisions[id] = { status: "on-checklist", by: actor, at: now(), checklistId: c.id };
        const issue = issueOrThrow(review, id);
        log("added-to-checklist", `Added ${label(issue)} to C-${c.number}. Asked of the fund: ${fundAction(issue)}`, {
          issueId: id,
          checklistId: c.id,
        });
      }
      break;
    }
    case "remove-from-checklist": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "draft") throw new ActionError("Only a draft checklist can be changed.");
      if (!c.issueIds.includes(action.issueId)) throw new ActionError("That finding is not on this checklist.");
      c.issueIds = c.issueIds.filter((x) => x !== action.issueId);
      delete review.decisions[action.issueId];
      log("removed-from-checklist", `Removed ${label(issueOrThrow(review, action.issueId))} from C-${c.number}; it is open again.`, {
        checklistId: c.id,
        issueId: action.issueId,
      });
      if (c.issueIds.length === 0) {
        review.checklists = review.checklists.filter((x) => x.id !== c.id);
        log("checklist-deleted", `Deleted empty draft C-${c.number}.`, { checklistId: c.id });
      }
      break;
    }
    case "dismiss": {
      const issue = issueOrThrow(review, action.issueId);
      if (!action.note?.trim()) throw new ActionError("Say why this is not an issue; the reason is kept in the audit trail.");
      if (statusOf(review, issue.id) !== "open") throw new ActionError("Only open findings can be dismissed.");
      review.decisions[issue.id] = { status: "dismissed", by: actor, at: now(), note: action.note };
      log("dismissed", `Dismissed ${label(issue)}. Reason: ${action.note}`, { issueId: issue.id });
      break;
    }
    case "check-quote": {
      // A person confirms an AI finding whose quote was not found: they read the document and the
      // problem is real. Their note says where it is. Only then can it go on a checklist.
      const issue = issueOrThrow(review, action.issueId);
      if (!issue.needsReview) throw new ActionError("This finding's quotes were already found in the document.");
      if (!action.note?.trim())
        throw new ActionError("Say where in the document you found the problem; the note is kept in the audit trail.");
      review.quoteChecks = { ...(review.quoteChecks ?? {}), [issue.id]: { by: actor, at: now(), note: action.note } };
      log("quote-checked", `Checked AI finding ${label(issue)} against the document. Note: ${action.note}`, { issueId: issue.id });
      break;
    }
    case "reopen": {
      const issue = issueOrThrow(review, action.issueId);
      const st = statusOf(review, issue.id);
      if (st !== "dismissed" && st !== "fund-resolved" && st !== "fund-not-applicable")
        throw new ActionError(st === "open" ? "This finding is already open." : "Change it on its checklist instead.");
      delete review.decisions[issue.id];
      log("reopened", `Reopened ${label(issue)} (was ${st})${action.note ? `. Note: ${action.note}` : ""}`, { issueId: issue.id });
      break;
    }
    case "approve-checklist": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "draft") throw new ActionError("Only a draft checklist can be approved.");
      c.status = "approved";
      c.approvedBy = actor;
      c.approvedAt = now();
      log("checklist-approved", `Approved C-${c.number} (${c.issueIds.length} item(s)) for sending to the fund. It can now be exported.`, {
        checklistId: c.id,
      });
      break;
    }
    case "mark-sent": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "approved") throw new ActionError("A checklist must be approved before it is marked as sent.");
      c.status = "sent";
      c.sentAt = now();
      for (const id of c.issueIds) review.decisions[id] = { status: "sent-to-fund", by: actor, at: now(), checklistId: c.id };
      log("checklist-sent", `Marked C-${c.number} as sent to the fund (the app does not send email itself).`, { checklistId: c.id });
      break;
    }
    case "record-response": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "sent" && c.status !== "answered")
        throw new ActionError("Answers can be recorded only after the checklist is sent.");
      if (!c.issueIds.includes(action.issueId)) throw new ActionError("That finding is not on this checklist.");
      if (!action.note?.trim()) throw new ActionError("Record what the fund said or sent.");
      const issue = issueOrThrow(review, action.issueId);
      c.responses[action.issueId] = { outcome: action.outcome, note: action.note, by: actor, at: now() };
      review.decisions[issue.id] = {
        status: action.outcome === "resolved" ? "fund-resolved" : "fund-not-applicable",
        by: actor,
        at: now(),
        note: action.note,
        checklistId: c.id,
      };
      if (c.issueIds.every((id) => c.responses[id])) c.status = "answered";
      log(
        "fund-response",
        `Fund ${action.outcome === "resolved" ? "resolved" : "said no change is needed for"} ${label(issue)} (C-${c.number}). Fund's answer: ${action.note}`,
        { checklistId: c.id, issueId: issue.id },
      );
      break;
    }
  }
  review.audit.push(...events);
  return { review, events };
}
