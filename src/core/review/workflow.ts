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
  Readiness,
  Review,
  ReviewSummary,
  Signature,
} from "../types";
import { fundNameOf } from "../parse/fund";
import { readableName } from "./present";
import { correctedFile, newerVersion } from "./versions";
import { isUnread, unreadState } from "./ai-reading";
import { RESOLVED, isResolved, statusOf } from "./status";
import { textKey, sectionsOf, readingSections } from "../signoff/sections";
import {
  PACKAGE_SIGNATURE,
  PACKAGE_STATEMENT,
  checksLabel,
  gate,
  isSigned,
  readinessOf,
  statementFor,
  viewItems,
  viewSections,
} from "../signoff/state";
import { CHECKLIST_VERSION, ITEMS } from "../signoff/items";

export { RESOLVED, isResolved, statusOf };

// Which part of the checklist a finding belongs to.
const GROUP: Record<IssueCategory, ChecklistGroup> = {
  "missing-attachment": "add",
  placeholder: "add",
  "missing-component": "add",
  "missing-text": "add",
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
  "outdated-limit": "clarify",
  other: "clarify",
};
export const GROUP_TITLE: Record<ChecklistGroup, string> = {
  add: "To add or complete",
  clarify: "To clarify (may need your legal counsel)",
  correct: "To correct",
};
export const GROUP_ORDER: ChecklistGroup[] = ["add", "clarify", "correct"];

export const groupOf = (i: Issue): ChecklistGroup => GROUP[i.category] ?? "clarify";

// What the fund is asked, in words addressed to the fund. Findings of the checks speak to the team ("Request
// Annex C from the client"), so the ones without a question of their own get one here.
const ASK: [RegExp, string][] = [
  [/^R-XREF/, "Which clause did you mean?"],
  [/^R-TERM-UNDEFINED/, "What does it mean, or which defined term did you mean?"],
  [/^R-TERM-UNUSED/, "Was a clause taken out, or can the definition go?"],
  [/^R-TERM-DUPLICATE/, "Which definition should stay?"],
  [/^R-NUMBER/, "Is a clause missing?"],
  [/^S-AML/, "Which documents do these investors have to send?"],
  [/^S-SIGN/, "Where should it be, or how do you record it?"],
];
export function fundAction(i: Issue): string {
  if (i.category === "embedded-instruction")
    return "This text is addressed to automated tools rather than to the parties. Where does it come from? Please remove it if you did not write it.";
  if (i.fix) return `Please replace "${i.fix.find}" with "${i.fix.replace}", or tell us the intended wording.`;
  if (i.counselQuestion) return i.counselQuestion;
  const title = i.title.replace(/\.$/, "");
  if (i.ruleId === "R-PLACEHOLDER") return "A value is still missing here. What should it be?";
  const ask = ASK.find(([rule]) => rule.test(i.ruleId))?.[1];
  if (ask) return `${title}. ${ask}`;
  if (i.category === "missing-attachment" || i.category === "missing-component")
    return `${title}. Please send it, or tell us why it is not needed.`;
  return `${title}. How should this read?`;
}

// The question as it goes to the fund: a person's own words when somebody changed them.
export const questionOf = (review: Pick<Review, "questions">, i: Issue): string => review.questions?.[i.id] ?? fundAction(i);

// The values a finding says are in conflict ("Minimum commitment differs: $1,000,000 vs $500,000"), for the
// fund to choose from. The app never says which one is right.
export function valuesOf(i: Issue): string[] {
  const m = i.title.match(/(?:differs|conflicts): (.+)$/);
  return m ? m[1].split(" vs ") : [];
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

// Whether the document may be digitized. People open this gate, never the app: every section has to be
// signed, every blocking finding settled, and everything else that src/core/signoff/state.ts lists.
export const readiness = (review: Review, all: Review[] = []): Readiness => readinessOf(gate(review, all));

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
  const g = gate(review, all);
  const sections = viewSections(review);
  return {
    id: review.id,
    createdAt: review.createdAt,
    createdBy: review.createdBy,
    fileName: review.fileName,
    title: fundNameOf(review.result.doc) ?? readableName(review.fileName),
    docType: review.result.doc.docType,
    readiness: readinessOf(g),
    aiUnread: unreadState(review.result.ai),
    aiLeftOut: review.result.ai.status === "not-run",
    correctedFile: correctedFile(review, all),
    newerId: newerVersion(review, all)?.id,
    counts: {
      S1: issues.filter((i) => i.severity === "S1").length,
      S2: issues.filter((i) => i.severity === "S2").length,
      S3: issues.filter((i) => i.severity === "S3").length,
      openS1: open("S1"),
      openS2: open("S2"),
      conditions: g.conditions.length,
      withFund: issues.filter((i) => statusOf(review, i.id) === "sent-to-fund").length,
      undecided: issues.filter((i) => statusOf(review, i.id) === "open").length,
      total: issues.length,
    },
    sections: {
      signed: sections.filter(isSigned).length,
      total: sections.length,
      left: sections.filter((x) => x.left).length,
    },
    packageSigned: PACKAGE_SIGNATURE ? !!review.signOff.package : null,
    gate: g.reasons.map((r) => r.text),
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
  | { type: "set-aside"; issueIds: string[]; note: string }
  | { type: "edit-question"; issueId: string; text: string }
  | { type: "approve-questions"; issueIds: string[] }
  | { type: "accept"; issueId: string; note: string }
  | { type: "check-quote"; issueId: string; note: string }
  | { type: "reopen"; issueId: string; note?: string }
  | { type: "go-on-without-ai"; note: string }
  | { type: "sign-section"; sectionId: string; as: Signature["kind"] }
  | { type: "check-item"; itemId: string; note?: string }
  | { type: "uncheck-item"; itemId: string }
  | { type: "sign-package" }
  | { type: "withdraw-signature"; sectionId: string | "package"; note: string }
  | { type: "approve-checklist"; checklistId: string }
  | { type: "mark-sent"; checklistId: string }
  | { type: "record-response"; checklistId: string; issueId: string; outcome: "resolved" | "not-applicable"; note: string; value?: string };

export class ActionError extends Error {}

const now = () => new Date().toISOString();

function issueOrThrow(review: Review, id: string): Issue {
  const issue = review.result.issues.find((i) => i.id === id);
  if (!issue) throw new ActionError("Unknown problem.");
  return issue;
}
function checklistOrThrow(review: Review, id: string): FundChecklist {
  const c = review.checklists.find((x) => x.id === id);
  if (!c) throw new ActionError("Unknown list of questions.");
  return c;
}
const label = (i: Issue) => `"${i.title}"`;
const named = (s: { label: string; title: string }) => (s.title ? `${s.label} (${s.title})` : s.label);

// Applies one action by a named person. Returns the changed review and the audit events to append.
// Throws ActionError when the action is not allowed in the current state.
export function applyAction(input: Review, actor: string, action: ReviewAction): { review: Review; events: AuditEvent[] } {
  if (!actor.trim()) throw new ActionError("Enter your name first; every decision is recorded with who made it.");
  const review: Review = structuredClone(input);
  const events: AuditEvent[] = [];
  const log = (a: string, detail: string, extra: Partial<AuditEvent> = {}) =>
    events.push({ id: crypto.randomUUID(), at: now(), actor, action: a, detail, ...extra });

  // A signature says that nothing blocking was open and everything had been looked at. When that stops
  // being true, it goes, and the section or package has to be signed again.
  const dropPackage = (why: string) => {
    if (!review.signOff.package) return;
    log("signature-dropped", `The signature of ${review.signOff.package.by} for the whole contract no longer counts: ${why}.`);
    delete review.signOff.package;
  };
  const dropSection = (id: string, why: string) => {
    const signature = review.signOff.sections[id];
    if (!signature) return;
    const s = readingSections(review.result.doc).find((x) => x.id === id);
    log("signature-dropped", `The signature of ${signature.by} on ${s ? named(s) : id} no longer counts: ${why}.`);
    delete review.signOff.sections[id];
  };

  switch (action.type) {
    case "add-to-checklist": {
      const ids = Array.from(new Set(action.issueIds));
      if (ids.length === 0) throw new ActionError("Pick at least one problem.");
      for (const id of ids) {
        const issue = issueOrThrow(review, id);
        if (statusOf(review, id) !== "open") throw new ActionError("Only open problems can be asked.");
        if (issue.needsReview && !review.quoteChecks?.[id])
          throw new ActionError(
            `"${issue.title}": the AI quoted words that are not in the contract. Check the contract first, or close it as not a problem.`,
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
        log("checklist-drafted", `Started the list of questions C-${c.number}.`, { checklistId: c.id });
      }
      for (const id of ids) {
        c.issueIds.push(id);
        review.decisions[id] = { status: "on-checklist", by: actor, at: now(), checklistId: c.id };
        const issue = issueOrThrow(review, id);
        log("added-to-checklist", `Added ${label(issue)} to C-${c.number}. Asked of the fund: ${questionOf(review, issue)}`, {
          issueId: id,
          checklistId: c.id,
        });
      }
      break;
    }
    case "remove-from-checklist": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "draft") throw new ActionError("Only questions that are not approved yet can be changed.");
      if (!c.issueIds.includes(action.issueId)) throw new ActionError("That question is not on this list.");
      c.issueIds = c.issueIds.filter((x) => x !== action.issueId);
      delete review.decisions[action.issueId];
      log("removed-from-checklist", `Removed ${label(issueOrThrow(review, action.issueId))} from C-${c.number}; it is open again.`, {
        checklistId: c.id,
        issueId: action.issueId,
      });
      if (c.issueIds.length === 0) {
        review.checklists = review.checklists.filter((x) => x.id !== c.id);
        log("checklist-deleted", `Deleted the empty list C-${c.number}.`, { checklistId: c.id });
      }
      break;
    }
    case "dismiss": {
      const issue = issueOrThrow(review, action.issueId);
      if (!action.note?.trim()) throw new ActionError("Say why this is not a problem; the reason is kept in the history.");
      if (statusOf(review, issue.id) !== "open") throw new ActionError("Only open problems can be dismissed.");
      review.decisions[issue.id] = { status: "dismissed", by: actor, at: now(), note: action.note };
      log("dismissed", `Closed as not a problem: ${label(issue)}. Reason: ${action.note}`, { issueId: issue.id });
      break;
    }
    case "set-aside": {
      // Small things of one kind, closed together with one reason. A finding that blocks the form always
      // gets its own decision.
      const ids = Array.from(new Set(action.issueIds));
      if (ids.length === 0) throw new ActionError("Pick at least one problem.");
      if (!action.note?.trim()) throw new ActionError("Say why these are set aside; the reason is kept in the history.");
      const issues = ids.map((id) => issueOrThrow(review, id));
      if (issues.some((i) => i.severity === "S1")) throw new ActionError("A problem that must be settled first needs its own decision.");
      if (ids.some((id) => statusOf(review, id) !== "open")) throw new ActionError("Only open problems can be set aside.");
      for (const i of issues) {
        review.decisions[i.id] = { status: "dismissed", by: actor, at: now(), note: action.note };
        log("dismissed", `Set aside ${label(i)}, with ${ids.length - 1} more. Reason: ${action.note}`, { issueId: i.id });
      }
      break;
    }
    case "edit-question": {
      const issue = issueOrThrow(review, action.issueId);
      const st = statusOf(review, issue.id);
      if (st !== "open" && st !== "on-checklist") throw new ActionError("This question has already gone to the fund.");
      const text = action.text?.trim();
      if (!text) throw new ActionError("Write the question, or leave it as it was.");
      review.questions = { ...(review.questions ?? {}), [issue.id]: text };
      log("question-edited", `Changed the question for the fund on ${label(issue)}: ${text}`, { issueId: issue.id });
      break;
    }
    case "approve-questions": {
      // The Legal team's one step: everything it wants to ask goes to the fund together. Nothing may be left
      // undecided, so nothing drops out of sight.
      const step = (a: ReviewAction) => {
        const r = applyAction(review, actor, a);
        Object.assign(review, r.review);
        events.push(...r.events);
      };
      const before = review.audit.length;
      if (action.issueIds.length > 0) step({ type: "add-to-checklist", issueIds: action.issueIds });
      const c = review.checklists.find((x) => x.status === "draft");
      if (!c) throw new ActionError("There is no question for the fund yet.");
      const left = review.result.issues.filter((i) => statusOf(review, i.id) === "open").length;
      if (left > 0) throw new ActionError(`${left} ${left === 1 ? "problem is" : "problems are"} not decided yet.`);
      step({ type: "approve-checklist", checklistId: c.id });
      step({ type: "mark-sent", checklistId: c.id });
      review.audit.length = before; // the events are added once, below
      break;
    }
    case "accept": {
      // It goes ahead although nobody fixed it, so the condition and the name are written down.
      const issue = issueOrThrow(review, action.issueId);
      if (issue.severity === "S1") throw new ActionError("A problem that must be settled first cannot go ahead with a condition.");
      if (!action.note?.trim()) throw new ActionError("Write the condition: what has to be true, or be done, for this to go ahead.");
      if (statusOf(review, issue.id) !== "open") throw new ActionError("Only open problems can go ahead with a condition.");
      if (needsHumanReview(review, issue)) throw new ActionError("Check this problem against the contract first.");
      review.decisions[issue.id] = { status: "accepted", by: actor, at: now(), note: action.note };
      log("accepted-with-condition", `Let ${label(issue)} go ahead with a condition: ${action.note}`, { issueId: issue.id });
      break;
    }
    case "check-quote": {
      // A person confirms an AI finding whose quote was not found: they read the document and the
      // problem is real. Their note says where it is. Only then can it go on a checklist.
      const issue = issueOrThrow(review, action.issueId);
      if (!issue.needsReview) throw new ActionError("This problem's quotes were already found in the contract.");
      if (!action.note?.trim()) throw new ActionError("Say where in the contract you found the problem; the note is kept in the history.");
      review.quoteChecks = { ...(review.quoteChecks ?? {}), [issue.id]: { by: actor, at: now(), note: action.note } };
      log("quote-checked", `Found in the contract: ${label(issue)}, which the AI had quoted with other words. Note: ${action.note}`, {
        issueId: issue.id,
      });
      break;
    }
    case "reopen": {
      const issue = issueOrThrow(review, action.issueId);
      const st = statusOf(review, issue.id);
      if (!RESOLVED.includes(st))
        throw new ActionError(st === "open" ? "This problem is already open." : "Change it on its list of questions instead.");
      delete review.decisions[issue.id];
      log("reopened", `Reopened ${label(issue)} (was ${st})${action.note ? `. Note: ${action.note}` : ""}`, { issueId: issue.id });
      for (const id of sectionsOf(readingSections(review.result.doc), issue)) dropSection(id, `"${issue.title}" was reopened`);
      dropPackage(`"${issue.title}" was reopened`);
      break;
    }
    case "go-on-without-ai": {
      // The AI could not read the document and a person decides not to wait for it.
      const ai = review.result.ai;
      if (!isUnread(ai) || ai.status === "running") throw new ActionError("There is no failed AI reading to set aside.");
      if (!action.note?.trim()) throw new ActionError("Say why you go on without the AI; the reason is kept in the history.");
      review.result.ai = { status: "not-run", message: `${actor} decided to go on without the AI reading. Reason: ${action.note}` };
      log("went-on-without-ai", `Went on without the AI reading (${ai.message ?? ai.status}). Reason: ${action.note}`);
      break;
    }
    case "sign-section": {
      const s = viewSections(review).find((x) => x.id === action.sectionId);
      if (!s) throw new ActionError("Unknown section.");
      if (isSigned(s)) throw new ActionError(`${s.label} is already signed by ${s.signature!.by}.`);
      if (action.as === "signed" && s.blocking.length > 0)
        throw new ActionError(`${s.label} has a problem to settle first, so it cannot be signed yet. You can mark it as read.`);
      if (action.as === "read" && s.blocking.length === 0) throw new ActionError(`Nothing blocks ${s.label}: sign it instead.`);
      const open = s.findings.filter((i) => !isResolved(review, i.id));
      const signature: Signature = {
        kind: action.as,
        by: actor,
        at: now(),
        statement: statementFor(s, action.as),
        textKey: textKey(review.result.doc, s),
        checklist: CHECKLIST_VERSION,
        checks: checksLabel(review),
        open: open.map((i) => i.id),
        settled: s.findings.filter((i) => isResolved(review, i.id)).map((i) => i.id),
        notChecked: viewItems(review)
          .filter((i) => i.item.scope === "section" && i.item.covers !== "all")
          .map((i) => i.item.id),
        asked: s.reread && !s.reread.all ? "changes" : "all",
      };
      review.signOff.sections[s.id] = signature;
      const asked = signature.asked === "changes" ? " Asked to read the changed and affected sentences only." : "";
      log(
        action.as === "signed" ? "section-signed" : "section-read",
        `${action.as === "signed" ? "Signed" : "Read"} ${named(s)}: "${signature.statement}"${asked} Problems still open on it: ${open.length}. Not checked by the app, read by the signer: ${signature.notChecked.join(", ") || "none"}. ${signature.checks}`,
      );
      break;
    }
    case "check-item": {
      const item = ITEMS.find((x) => x.id === action.itemId);
      if (!item) throw new ActionError("Unknown item.");
      if (item.scope === "section") throw new ActionError("This item is checked section by section, by whoever signs each one.");
      const view = viewItems(review).find((x) => x.item.id === item.id)!;
      if (view.by.length > 0) throw new ActionError(`${item.id} was already checked by ${view.by[0]}.`);
      if (!view.reason) throw new ActionError("The app has checked the whole of this item.");
      review.signOff.items[item.id] = { by: actor, at: now(), ...(action.note?.trim() ? { note: action.note } : {}) };
      log("item-checked", `Checked ${item.id} ${item.name} on the whole contract.${action.note?.trim() ? ` Note: ${action.note}` : ""}`);
      break;
    }
    case "uncheck-item": {
      const check = review.signOff.items[action.itemId];
      if (!check) throw new ActionError("Nobody has checked this item.");
      delete review.signOff.items[action.itemId];
      log("item-unchecked", `Took back the check of ${action.itemId} (made by ${check.by}).`);
      dropPackage(`the check of ${action.itemId} was taken back`);
      break;
    }
    case "sign-package": {
      if (!PACKAGE_SIGNATURE) throw new ActionError("This contract does not need a signature for the whole of it.");
      if (review.signOff.package) throw new ActionError(`The whole contract is already signed by ${review.signOff.package.by}.`);
      const waiting = gate(review).reasons.filter((r) => r.kind !== "package");
      if (waiting.length > 0) throw new ActionError(`Not yet: ${waiting.map((r) => r.text).join(". ")}.`);
      const all = { from: 0, to: review.result.doc.paragraphs.length };
      review.signOff.package = {
        kind: "signed",
        by: actor,
        at: now(),
        statement: PACKAGE_STATEMENT,
        textKey: textKey(review.result.doc, all),
        checklist: CHECKLIST_VERSION,
        checks: checksLabel(review),
        open: review.result.issues.filter((i) => !isResolved(review, i.id)).map((i) => i.id),
        settled: review.result.issues.filter((i) => isResolved(review, i.id)).map((i) => i.id),
        notChecked: [],
        asked: "all",
      };
      log("package-signed", `Signed the whole contract: "${PACKAGE_STATEMENT}" ${checksLabel(review)}`);
      break;
    }
    case "withdraw-signature": {
      if (!action.note?.trim()) throw new ActionError("Say why the signature is taken back; the reason is kept in the history.");
      const why = `taken back. Reason: ${action.note}`;
      if (action.sectionId === "package") {
        if (!review.signOff.package) throw new ActionError("The whole contract is not signed.");
        dropPackage(why);
      } else {
        if (!review.signOff.sections[action.sectionId]) throw new ActionError("This section is not signed.");
        dropSection(action.sectionId, why);
        dropPackage("a section signature was taken back");
      }
      break;
    }
    case "approve-checklist": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "draft") throw new ActionError("Only questions that are not approved yet can be approved.");
      c.status = "approved";
      c.approvedBy = actor;
      c.approvedAt = now();
      c.link = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "");
      log("checklist-approved", `Approved C-${c.number} (${c.issueIds.length} question(s)) for the fund.`, {
        checklistId: c.id,
      });
      break;
    }
    case "mark-sent": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "approved") throw new ActionError("The questions must be approved before they are marked as sent.");
      c.status = "sent";
      c.sentAt = now();
      for (const id of c.issueIds) review.decisions[id] = { status: "sent-to-fund", by: actor, at: now(), checklistId: c.id };
      log("checklist-sent", `Marked C-${c.number} as sent to the fund (the app does not send email itself).`, { checklistId: c.id });
      break;
    }
    case "record-response": {
      const c = checklistOrThrow(review, action.checklistId);
      if (c.status !== "sent" && c.status !== "answered")
        throw new ActionError("Answers can be recorded only after the questions are sent.");
      if (!c.issueIds.includes(action.issueId)) throw new ActionError("That question is not on this list.");
      if (!action.note?.trim()) throw new ActionError("Record what the fund said or sent.");
      const issue = issueOrThrow(review, action.issueId);
      c.responses[action.issueId] = {
        outcome: action.outcome,
        ...(action.value ? { value: action.value } : {}),
        note: action.note,
        by: actor,
        at: now(),
      };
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
