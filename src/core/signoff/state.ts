// Where a document stands on the way to digitization: the 26 items, the sections people sign, and the
// gate. Everything here is worked out from the saved review and nothing is stored, so what the screen
// says can never differ from what the gate does.
//
// Two rules matter most:
// - An item reads "checked, nothing found" only when a rule covers the whole of it and that rule ran.
//   Part of a check, or an AI reading, leaves it "not checked" with the reason until a person checks it.
// - The gate opens on signatures and settled findings, never by itself.
import { isUnread } from "../review/ai-reading";
import { statusOf } from "../review/status";
import { correctedFile } from "../review/versions";
import type { Issue, IssueStatus, Readiness, Reread, Review, SignOff, Signature } from "../types";
import { CHECKLIST_VERSION, ITEMS, itemOf, type ChecklistItem } from "./items";
import { readingSections, sectionsOf, type ReadingSection } from "./sections";

// One signature for the whole package, on top of the sections: the person who signs Section 2 does not
// see that Section 9 says something else. It is a proposal that Ethan has not confirmed. Set this to
// false to take it out: the gate then asks for the section signatures only, and the items that need the
// whole file stay on the list, marked as not checked.
export const PACKAGE_SIGNATURE: boolean = true;

export const emptySignOff = (): SignOff => ({ sections: {}, items: {}, reread: {} });

const SIGNED_STATEMENT =
  "I read this section in this version and found nothing open that stops the online form. This is not a legal opinion.";
const READ_STATEMENT = "I read this section in this version. A problem on it that stops the form is still open.";
// Whoever reads only the marked passages must not put their name to the rest: it may be a different person.
const AGAIN = "I read every passage marked to read again in this section";
const restBy = (by: string) => `The rest has not changed since ${by} put their name to it.`;

// The sentence a person puts their name to when they sign this section, or mark it as read.
export function statementFor(s: Pick<SectionView, "reread">, as: Signature["kind"]): string {
  const r = s.reread;
  if (!r || r.all) return as === "signed" ? SIGNED_STATEMENT : READ_STATEMENT;
  return as === "signed"
    ? `${AGAIN}, and found nothing open that stops the online form. ${restBy(r.by)} This is not a legal opinion.`
    : `${AGAIN}. A problem on it that stops the form is still open. ${restBy(r.by)}`;
}

export const PACKAGE_STATEMENT =
  "I checked the items that need the whole contract in this version and found nothing open that stops the online form. This is not a legal opinion.";

// Settled in this version of the file. "The fund resolved it" is not on the list: the text a person is
// looking at still holds the problem until the corrected file arrives.
const SETTLED_HERE: IssueStatus[] = ["dismissed", "fund-not-applicable", "accepted"];
const settledHere = (r: Review, i: Issue) => SETTLED_HERE.includes(statusOf(r, i.id));

export type SectionState =
  | "to-read" // nobody has read it
  | "changed" // read in the version before; something in it, or something it depends on, has changed
  | "reopened" // signed in this version, and a finding came up or was reopened after that
  | "read" // read, not signed: a blocking finding was open
  | "signed"
  | "kept"; // signed in the version before, and nothing it depends on has changed

export interface SectionView extends ReadingSection {
  state: SectionState;
  findings: Issue[];
  blocking: Issue[]; // blocking findings not settled in this version
  undecided: Issue[]; // findings nobody has decided on
  signature?: Signature;
  reread?: Reread; // what to read again, when it is not the whole section for the first time
  left: boolean; // a person has something to do here now
}

export function viewSections(review: Review): SectionView[] {
  const sections = readingSections(review.result.doc);
  const about = new Map(review.result.issues.map((i) => [i.id, sectionsOf(sections, i)]));
  return sections.map((s) => {
    const findings = review.result.issues.filter((i) => about.get(i.id)!.includes(s.id));
    const blocking = findings.filter((i) => i.severity === "S1" && !settledHere(review, i));
    const undecided = findings.filter((i) => statusOf(review, i.id) === "open");
    const signature = review.signOff.sections[s.id];
    let reread: Reread | undefined = review.signOff.reread[s.id];
    let state: SectionState = reread ? "changed" : "to-read";
    if (signature) {
      const since = findings.filter((i) => statusOf(review, i.id) === "open" && !signature.open.includes(i.id) && i.severity !== "S3");
      if (since.length > 0) {
        state = "reopened";
        reread = {
          by: signature.by,
          all: false,
          reasons: [`${since.length} problem${since.length === 1 ? " came" : "s came"} up after ${signature.by} signed it.`],
          marks: since.flatMap((i) => i.evidence.map((e) => ({ paraIdx: e.paraIdx, changed: false, why: i.title, words: e.quote }))),
          removed: [],
        };
      } else {
        state = signature.kind === "read" ? "read" : signature.keptFrom ? "kept" : "signed";
        reread = undefined;
      }
    }
    const done = state === "signed" || state === "kept" || (state === "read" && blocking.length > 0 && undecided.length === 0);
    return { ...s, state, findings, blocking, undecided, signature, reread, left: !done };
  });
}

export const isSigned = (s: Pick<SectionView, "state">) => s.state === "signed" || s.state === "kept";

export type ItemState = "clear" | "findings" | "not-checked" | "by-person";

export interface ItemView {
  item: ChecklistItem;
  state: ItemState;
  findings: Issue[];
  open: number; // findings not settled yet
  reason: string; // not checked: why. Also set beside findings when the rest of the item is not checked.
  by: string[]; // who checked it, when a person did
  at?: string;
  note?: string;
  read?: { signed: number; total: number }; // items judged section by section
}

// Why the rules of an item could not do their work on this document, or null.
function notRun(review: Review, item: ChecklistItem): string | null {
  const { doc, checkPacks, paths } = review.result;
  if (item.rules.some((r) => r.startsWith("S-")) && !checkPacks.includes("subscription"))
    return "The app checks this on subscription documents only, and did not read this file as one.";
  const failed = item.rules.find((r) => doc.warnings.some((w) => w.startsWith("Check failed") && w.includes(`${r}:`)));
  if (failed) return `The check ${failed} stopped with an error on this contract.`;
  if (["C1", "C3"].includes(item.id) && doc.warnings.some((w) => w.includes("automatic numbering")))
    return "The section numbers in this Word file are automatic, and the app cannot see them.";
  if (item.id === "F2" && (paths ?? []).length === 0)
    return "The app could not follow this questionnaire: it is not laid out in a way it can read.";
  if (item.id === "G1" && !doc.formElements.some((f) => f.kind === "checkbox"))
    return "The app could not read which investor types the questionnaire offers.";
  return null;
}

// What the AI adds to the reason. One reading can miss problems, so it never makes an item "checked".
function aiPart(review: Review, item: ChecklistItem): string {
  if (!["B2", "B3", "C2", "D2", "E1", "F1", "F2", "F3", "G3", "I2", "I3", "J1"].includes(item.id)) return "";
  const ai = review.result.ai;
  if (ai.status === "ok") return " The AI read for it too, and one reading can miss problems.";
  if (ai.status === "running") return " The AI is still reading.";
  return " The AI has not read this contract.";
}

export function viewItems(review: Review, sections = viewSections(review)): ItemView[] {
  const signed = sections.filter(isSigned);
  return ITEMS.map((item): ItemView => {
    const findings = review.result.issues.filter((i) => itemOf(i) === item.id);
    const open = findings.filter((i) => ["open", "on-checklist", "sent-to-fund", "fund-resolved"].includes(statusOf(review, i.id))).length;
    const stopped = notRun(review, item);
    const whole = item.covers === "all" && !stopped;
    const read = item.scope === "section" ? { signed: signed.length, total: sections.length } : undefined;
    const check = review.signOff.items[item.id];
    const everySection = !!read && read.signed === read.total;
    const by = check ? [check.by] : everySection && !whole ? Array.from(new Set(signed.map((s) => s.signature!.by))) : [];
    const reason = whole || by.length > 0 ? "" : `${stopped ?? item.gap}${aiPart(review, item)}`;
    const base = { item, findings, open, reason, by, at: check?.at, note: check?.note, read };
    if (open > 0) return { ...base, state: "findings" };
    if (by.length > 0) return { ...base, state: "by-person" };
    if (whole) return { ...base, state: findings.length > 0 ? "findings" : "clear" };
    return { ...base, state: "not-checked" };
  });
}

export interface GateReason {
  kind: "blocking" | "ai" | "corrected-file" | "conditions" | "sections" | "items" | "package";
  text: string;
  count: number;
}
export interface Gate {
  open: boolean;
  reasons: GateReason[]; // what keeps it closed
  conditions: Issue[]; // findings that go ahead with a written condition
}

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// `all` holds the saved reviews, to see whether the corrected file has already arrived.
export function gate(review: Review, all: Review[] = [], opts = { packageSignature: PACKAGE_SIGNATURE }): Gate {
  const issues = review.result.issues;
  const sections = viewSections(review);
  const reasons: GateReason[] = [];
  const add = (kind: GateReason["kind"], count: number, text: string) => count > 0 && reasons.push({ kind, count, text });

  const pending = (i: Issue) => !settledHere(review, i) && statusOf(review, i.id) !== "fund-resolved";
  const blocking = issues.filter((i) => i.severity === "S1" && pending(i)).length;
  add("blocking", blocking, `${n(blocking, "problem")} to settle first`);
  if (isUnread(review.result.ai))
    add("ai", 1, review.result.ai.status === "running" ? "The AI is still reading" : "The AI has not read this document");

  // The fund saying "we corrected it" does not correct this file: the corrected one has to be checked.
  const promised = issues.filter((i) => statusOf(review, i.id) === "fund-resolved").length;
  add(
    "corrected-file",
    promised,
    correctedFile(review, all) === "received"
      ? "A newer version of this contract has arrived. Continue there"
      : `The fund says it corrected ${n(promised, "problem")}. The corrected file has not been checked yet`,
  );
  const s2 = issues.filter((i) => i.severity === "S2" && pending(i)).length;
  add("conditions", s2, `${n(s2, "problem needs", "problems need")} an answer or a written condition`);

  const unsigned = sections.filter((s) => !isSigned(s)).length;
  add("sections", unsigned, `${unsigned} of ${n(sections.length, "section")} to sign`);
  if (opts.packageSignature) {
    const items = viewItems(review, sections).filter((i) => i.item.scope === "document" && i.reason).length;
    add("items", items, `${n(items, "item")} of the whole package to check`);
    add("package", review.signOff.package ? 0 : 1, "The whole contract is not signed");
  }
  const conditions = issues.filter((i) => statusOf(review, i.id) === "accepted");
  return { open: reasons.length === 0, reasons, conditions };
}

export function readinessOf(g: Gate): Readiness {
  if (g.reasons.some((r) => r.kind === "blocking")) return "blocked";
  if (g.reasons.some((r) => r.kind === "ai")) return "unread";
  if (!g.open) return "to-sign";
  return g.conditions.length > 0 ? "conditional" : "ready";
}

// Which rules and which AI had looked at the document when somebody signed.
export function checksLabel(review: Review): string {
  const ai = review.result.ai;
  const model = ai.status !== "ok" ? "AI reading: none" : `AI reading: ${ai.model ?? "saved with the sample"}`;
  return `Rules: ${review.result.checkPacks.join(", ")}. ${model}. Checklist ${CHECKLIST_VERSION}.`;
}
