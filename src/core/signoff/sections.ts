// Cuts a document into the sections people read and sign, one after the other. Every paragraph is in
// exactly one of them, so nothing can be left unread because it had no number: the pages before
// section 1, the signature pages and a form after them are sections of their own.
import { hash } from "../checks/util";
import type { DocModel, Issue, Section } from "../types";

export interface ReadingSection {
  id: string; // "2", "Article 2", "Annex A", "opening", "signature"
  label: string; // "Section 2", "Annex A", "Opening pages"
  title: string;
  from: number; // first paragraph
  to: number; // one after the last
  words: number;
}

const SIGNATURE_HEADING = /^(?:[A-Z][A-Z .,’'()&-]*\s)?SIGNATURE PAGES?\b(?!.*[a-z]{3})/;
const EXECUTION_HEADING = /^EXECUTION(?:\s+(?:PAGES?|BLOCKS?|BY\b[A-Z ,’'()&-]*|OF\b[A-Z ,’'()&-]*))\.?$/; // "EXECUTION BY THE APPLICANT"
const FORM_HEADING = /^[A-Z][A-Z .,’'&/-]*\b(?:FORM|QUESTIONNAIRE|SUPPLEMENT|CHECKLIST|CERTIFICATION)S?$/;
// "2. SUBSCRIPTION" on a line of its own above "2.1 ...".
const NUMBER_HEADING = /^(\d{1,2})\.?\s+(\S.{0,70})$/;

const ACRONYMS = /\b(?:aml|kyc|erisa|fatca|crs|irs|lpa|u\.s\.)(?=\W|$)/gi;
const sentenceCase = (s: string) =>
  s === s.toUpperCase() ? (s.charAt(0) + s.slice(1).toLowerCase()).replace(ACRONYMS, (x) => x.toUpperCase()) : s;
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

interface Start {
  id: string;
  label: string;
  title: string;
}

export function readingSections(doc: DocModel): ReadingSection[] {
  const byId = new Map(doc.sections.map((s) => [s.id, s]));
  const topOf = (s: Section): Start => {
    const root = s.id.split(" / ")[0];
    if (root !== s.id) return start(byId.get(root)!);
    if (s.kind !== "section") return start(s);
    const parent = s.parentId ? byId.get(s.parentId) : undefined;
    if (parent) return start(parent);
    const top = s.number.split(".")[0];
    return { id: top, label: `Section ${top}`, title: s.number === top ? s.title : "" };
  };
  const out: ReadingSection[] = [];
  const used = new Map<string, number>();
  let key = ""; // the id before it was made unique
  const open = (s: Start, at: number) => {
    key = s.id;
    const n = (used.get(s.id) ?? 0) + 1;
    used.set(s.id, n);
    out.push({ ...s, id: n > 1 ? `${s.id}#${n}` : s.id, title: sentenceCase(s.title), from: at, to: at + 1, words: 0 });
  };

  let form = false; // inside the signature pages or a form after them: only a new heading ends it
  for (const p of doc.paragraphs) {
    const section = p.sectionId ? byId.get(p.sectionId) : undefined;
    const starts = section?.paraIdx === p.idx;
    const ahead = doc.paragraphs[p.idx + 1];
    const next = ahead?.sectionId ? byId.get(ahead.sectionId) : undefined;
    const heading = !starts && p.text.match(NUMBER_HEADING);
    if (heading && next?.paraIdx === p.idx + 1 && next.kind === "section" && !next.parentId && next.number.split(".")[0] === heading[1]) {
      if (key !== heading[1]) open({ id: heading[1], label: `Section ${heading[1]}`, title: heading[2] }, p.idx);
      form = false;
    } else if (starts && section) {
      const top = topOf(section);
      if (top.id !== key) open(top, p.idx);
      form = false;
    } else if (!section?.id.includes(" / ") && isSignatureStart(doc, p.idx) && !isAttachment(section, byId)) {
      if (key !== "signature") open({ id: "signature", label: "Signature pages", title: "" }, p.idx);
      form = true;
    } else if (form && FORM_HEADING.test(p.text) && !SIGNATURE_HEADING.test(doc.paragraphs[p.idx - 1].text)) {
      open({ id: p.text.toLowerCase(), label: sentenceCase(p.text), title: "" }, p.idx);
    } else if (out.length === 0) {
      open(
        doc.sections.length > 0 ? { id: "opening", label: "Opening pages", title: "" } : { id: "all", label: "Whole text", title: "" },
        p.idx,
      );
    }
    const now = out[out.length - 1];
    now.to = p.idx + 1;
    now.words += wordCount(p.text);
  }
  return out;
}

function start(s: Section): Start {
  return { id: s.id, label: s.kind === "section" ? `Section ${s.number}` : s.id, title: s.title };
}

function isAttachment(s: Section | undefined, byId: Map<string, Section>): boolean {
  for (let at = s; at; at = at.parentId ? byId.get(at.parentId) : undefined)
    if (["annex", "exhibit", "schedule", "appendix"].includes(at.kind)) return true;
  return false;
}

// "SIGNATURE PAGE", or "IN WITNESS WHEREOF" when no such heading stands just above it.
function isSignatureStart(doc: DocModel, idx: number): boolean {
  const text = doc.paragraphs[idx].text;
  if (text.length < 120 && (SIGNATURE_HEADING.test(text) || EXECUTION_HEADING.test(text))) return true;
  return /^IN WITNESS WHEREOF/i.test(text);
}

// Rules that report something about the package as a whole quote its first line only because every
// finding needs a quote. They belong to no section.
export const aboutThePackage = (i: Issue) => i.ruleId === "S-PACKAGE" || (i.ruleId === "R-CUT" && i.title.startsWith("Page "));

// The sections a finding is about. A conflict between two clauses is in both.
export function sectionsOf(sections: ReadingSection[], issue: Issue): string[] {
  if (aboutThePackage(issue)) return [];
  const ids = issue.evidence.map((e) => sections.find((s) => e.paraIdx >= s.from && e.paraIdx < s.to)?.id);
  return Array.from(new Set(ids.filter((x): x is string => !!x)));
}

const plain = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
export const paragraphsOf = (doc: DocModel, s: Pick<ReadingSection, "from" | "to">) =>
  doc.paragraphs.slice(s.from, s.to).map((p) => plain(p.text));

// Identifies exactly the words that were read, so a signature cannot be moved to other words.
export const textKey = (doc: DocModel, s: Pick<ReadingSection, "from" | "to">) => {
  const text = paragraphsOf(doc, s).join("\n");
  return `${text.length}-${hash(text)}-${hash(text.split("").reverse().join(""))}`;
};
