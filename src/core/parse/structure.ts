// Builds the document model: sections, defined terms and cross-references.
import type { CrossRef, DefinedTerm, DocModel, Paragraph, Section, SectionKind } from "../types";
import { detectDocType, extractFacts, extractFormElements } from "./facts";

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
export function romanToInt(s: string): number | null {
  const up = s.toUpperCase();
  if (!/^[IVXLC]+$/.test(up)) return null;
  let total = 0;
  for (let i = 0; i < up.length; i++) {
    const v = ROMAN[up[i]];
    const next = ROMAN[up[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  return total;
}
function articleNumber(token: string): string {
  if (/^\d+$/.test(token)) return token;
  const n = romanToInt(token);
  return n === null ? token : String(n);
}

const ATTACHMENT_KINDS: Record<string, SectionKind> = {
  annex: "annex",
  exhibit: "exhibit",
  schedule: "schedule",
  appendix: "appendix",
};
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

function headingLike(text: string, title = ""): boolean {
  // "ANNEX A. INVESTOR QUESTIONNAIRE" is a heading; "Annex A have the meanings ..." (a wrapped line) is not.
  if (title && /^[a-z]/.test(title)) return false;
  return text.length <= 120 && !/[;,]$/.test(text) && text.split(/\s+/).length <= 14;
}

// "Article 6. Issue of shares. The Applicant becomes ...": a heading with its text on the same line.
const startsWithTitle = (text: string) => /^ARTICLE\s+(?:[IVXLC]+|\d+)\s*[.:–—-]\s*[A-Z][^.]{1,80}\.\s+["“(]?[A-Z]/i.test(text);

function titleFrom(rest: string): string {
  // "Subscription. The Investor hereby ..." -> "Subscription"
  const m = rest.match(/^([^.]{1,80}?)\.(\s|$)/);
  if (m && m[1].split(/\s+/).length <= 8) return m[1].trim();
  return rest.length <= 80 ? rest.replace(/[.:]$/, "").trim() : "";
}

// "ANNEX C" alone on its line, with "Qualified Purchaser Questionnaire" on the next one.
function titleOnNextLine(next: string): string {
  const words = next.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 12 || /[.:;,?]$/.test(next) || /^[("\[“•]/.test(next)) return "";
  if (/^(?:ARTICLE|SECTION|PART|ANNEX|EXHIBIT|SCHEDULE|APPENDIX)\b/i.test(next)) return "";
  const small = /^(?:of|and|the|for|to|or|as|in|by|with|a|an)$/i;
  return words.every((w) => small.test(w) || /^[A-Z(/&-]/.test(w)) ? next : "";
}

// "3. The Subscriber agrees that ...": a plain number is a section when the text itself speaks of
// "this Section 3" or "Section 8 hereof" and the numbers run 1, 2, 3 ... Otherwise it is a list item.
function bareSectionNumbers(paragraphs: string[]): Set<number> {
  if (paragraphs.some((p) => /^(?:Section|ARTICLE)\s+[\dIVX]+\b/i.test(p) || /^\d+\.\d+\.?\s/.test(p))) return new Set();
  const all = paragraphs.join("\n");
  if (!/\bthis Section \d{1,2}\b|\bSection \d{1,2} (?:hereof|below|above|of this)\b/.test(all)) return new Set();
  const run: number[] = [];
  for (let i = 0; i < paragraphs.length; i++) {
    if (/^(?:ANNEX|EXHIBIT|SCHEDULE|APPENDIX)\s+[A-Z\d]/i.test(paragraphs[i]) && run.length) break;
    if (Number(paragraphs[i].match(/^(\d{1,2})\.\s+\S/)?.[1]) === run.length + 1) run.push(i);
  }
  return run.length >= 5 ? new Set(run) : new Set();
}

export function buildDocModel(
  id: string,
  name: string,
  format: DocModel["format"],
  rawParagraphs: string[],
  warnings: string[] = [],
): DocModel {
  const paragraphs: Paragraph[] = [];
  const sections: Section[] = [];
  let article: Section | null = null;
  let numbered: Section | null = null;
  let attachment: Section | null = null;
  let part: Section | null = null;
  const bareNumbers = bareSectionNumbers(rawParagraphs);
  let runningHeader = false; // the paragraph repeats the heading of the annex it is in, as a page header does

  rawParagraphs.forEach((text, idx) => {
    let heading: Section | null = null;
    let m: RegExpMatchArray | null;
    runningHeader = false;

    if ((m = text.match(/^ARTICLE\s+([IVXLC]+|\d+)\b\.?\s*[-–—:.]?\s*(.*)$/i)) && (headingLike(text, m[2]) || startsWithTitle(text))) {
      const num = articleNumber(m[1]);
      heading = {
        id: `Article ${num}`,
        kind: "article",
        number: num,
        label: `Article ${m[1]}`,
        title: headingLike(text, m[2]) ? m[2].trim() : titleFrom(m[2]),
        paraIdx: idx,
        parentId: attachment?.id ?? null,
      };
      article = heading;
      numbered = null;
      part = null;
    } else if (
      (m = text.match(/^(ANNEX|EXHIBIT|SCHEDULE|APPENDIX)\s+([A-Z]|\d{1,2})\b\.?\s*[-–—:.]?\s*(.*)$/i)) &&
      headingLike(text, m[3])
    ) {
      const kind = ATTACHMENT_KINDS[m[1].toLowerCase()];
      const num = m[2].toUpperCase();
      const title = m[3].trim();
      if (
        attachment?.kind === kind &&
        attachment.number === num &&
        (!title || !attachment.title || title.toLowerCase() === attachment.title.toLowerCase())
      ) {
        runningHeader = true;
        attachment.title ||= title;
      } else {
        heading = {
          id: `${capitalize(m[1])} ${num}`,
          kind,
          number: num,
          label: `${capitalize(m[1])} ${num}`,
          title: title || titleOnNextLine(rawParagraphs[idx + 1] ?? ""),
          paraIdx: idx,
          parentId: null,
        };
        attachment = heading;
        article = null;
        numbered = null;
        part = null;
      }
    } else if ((m = text.match(/^PART\s+([A-Z]|\d{1,2})\b\.?\s*[-–—:.]?\s*(.*)$/i)) && headingLike(text, m[2])) {
      const num = m[1].toUpperCase();
      const parentId = attachment?.id ?? null;
      heading = {
        id: parentId ? `${parentId} / Part ${num}` : `Part ${num}`,
        kind: "part",
        number: num,
        label: `Part ${num}`,
        title: m[2].trim(),
        paraIdx: idx,
        parentId,
      };
      part = heading;
    } else if ((m = text.match(/^(?:Section\s+)?(\d+(?:\.\d+)+)\.?\s+(?![a-z])(\S.*)$/))) {
      const num = m[1];
      const top = num.split(".")[0];
      const parentArticle = article && article.number === top ? article : null;
      const scope = attachment ? `${attachment.id} / ` : "";
      heading = {
        id: `${scope}${num}`,
        kind: "section",
        number: num,
        label: `Section ${num}`,
        title: titleFrom(m[2]),
        paraIdx: idx,
        parentId: parentArticle?.id ?? attachment?.id ?? null,
      };
      numbered = heading;
    } else if ((m = text.match(bareNumbers.has(idx) ? /^(\d{1,2})\.\s+(\S.*)$/ : /^Section\s+(\d{1,3})\.\s*(\S.*)?$/i)) && !attachment) {
      // "Section 3. Representations of the Investor. The Investor hereby ...": one number, no article above it.
      heading = {
        id: m[1],
        kind: "section",
        number: m[1],
        label: `Section ${m[1]}`,
        title: titleFrom(m[2] ?? ""),
        paraIdx: idx,
        parentId: null,
      };
      article = null;
      numbered = heading;
    }

    if (heading) sections.push(heading);
    const innermost = numbered ?? part ?? article ?? attachment;
    paragraphs.push({
      idx,
      text,
      sectionId: innermost ? (innermost as Section).id : null,
      isHeading: runningHeader || (!!heading && heading.kind !== "section" && !(heading.kind === "article" && !headingLike(text))),
    });
  });

  const definitions = findDefinitions(paragraphs);
  const crossRefs = findCrossRefs(paragraphs, new Set(sections.filter((s) => s.kind === "section").map((s) => s.number)));
  return {
    id,
    name,
    format,
    docType: detectDocType(paragraphs),
    uploadedAt: new Date().toISOString(),
    paragraphs,
    sections,
    definitions,
    crossRefs,
    facts: extractFacts(paragraphs),
    formElements: extractFormElements(paragraphs),
    warnings,
  };
}

// ---------- defined terms ----------

const MEANS_RE =
  /["“]([A-Z][^"”]{0,79})["”]\s+(?:shall\s+)?(?:means?|has the meanings?|have the meanings?|shall have the meanings?|refers? to|is defined as)\b/g;
const PAREN_RE = /\(([^()]{1,200})\)/g;
const PAREN_TERM_RE =
  /^\s*(?:(?:together|collectively|each|individually|hereinafter(?: referred to as)?)\s*,?\s*)?(?:(?:the|this|a|an|each|such|any)\s+)?["“]([A-Z][^"”]{0,79})["”]/;

// '... known together as the "Fund Papers"', 'A "Family Company" is an entity that ...'
const REFERRED_RE =
  /\b(?:referred to|known)(?:\s+(?:herein|hereinafter|in this [A-Z]\w+|together|collectively|individually)){0,3}\s+as\s+(?:(?:the|an?)\s+)?["“]([A-Z][^"”]{0,79})["”]/g;
const IS_A_RE = /(?:^|[.;]\s+|(?:^|\s)\d{1,3}\s+)(?:An?|The)\s+["“]([A-Z][^"”]{0,79})["”]\s+(?:is|includes)\s+(?:an?|any|the)\b/g;
// 'An Obligated Person is a person who ...': a definition written without quotation marks.
const PLAIN_IS_A_RE = /(?:^|[.?;]\s+)An?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\s+is\s+an?\s/g;
// A term at the end of a longer parenthesis: '(each such other person, a "Beneficial Owner")'. Brackets
// inside it, as in '(groups (A) and (B), each a "Barred Investor")', are allowed.
// A footnote number may stand before the closing bracket.
const PAREN_END_RE = /\([^()]*(?:\([^()]*\)[^()]*)*\b(?:the|an?|each)\s+["“]([A-Z][^"”]{0,79})["”]\d{0,2}\)/g;
// 'Section 5 ("Risk Factors")' names the title of a section, usually in another document.
const TITLE_BEFORE_RE = /\b(?:Section|Article|Part|Item|Annex|Exhibit|Schedule|Appendix)\s+[\dA-Z.()]+\s*$/;

export function findDefinitions(paragraphs: Paragraph[]): DefinedTerm[] {
  const out: DefinedTerm[] = [];
  const add = (p: Paragraph, term: string, at: number, style: DefinedTerm["style"]) => {
    const name = term.replace(/[.,;]+$/, "").trim(); // American style puts the full stop inside the quotation marks
    if (out.some((d) => d.paraIdx === p.idx && d.term === name)) return;
    out.push({ term: name, paraIdx: p.idx, sectionId: p.sectionId, definition: sentenceAround(p.text, at), style });
  };
  for (const p of paragraphs) {
    for (const m of p.text.matchAll(MEANS_RE)) {
      out.push({
        term: m[1].trim(),
        paraIdx: p.idx,
        sectionId: p.sectionId,
        definition: sentenceAround(p.text, m.index ?? 0),
        style: "means",
      });
    }
    for (const m of p.text.matchAll(PAREN_RE)) {
      const inner = m[1];
      const first = inner.match(PAREN_TERM_RE);
      if (!first || TITLE_BEFORE_RE.test(p.text.slice(0, m.index))) continue;
      // also catch "(the "A" and the "B")"
      for (const q of inner.matchAll(/["“]([A-Z][^"”]{0,79})["”]/g)) {
        out.push({
          term: q[1].trim(),
          paraIdx: p.idx,
          sectionId: p.sectionId,
          definition: sentenceAround(p.text, m.index ?? 0),
          style: "parenthetical",
        });
      }
    }
    for (const m of p.text.matchAll(PAREN_END_RE)) add(p, m[1], m.index, "parenthetical");
    for (const re of [REFERRED_RE, IS_A_RE, PLAIN_IS_A_RE]) for (const m of p.text.matchAll(re)) add(p, m[1], m.index, "means");
  }
  return out;
}

export function sentenceAround(text: string, pos: number): string {
  const start = Math.max(text.lastIndexOf(". ", pos) + 1, 0);
  let end = text.indexOf(". ", pos);
  end = end === -1 ? text.length : end + 1;
  return text.slice(start, end).trim();
}

// ---------- cross-references ----------

const NUM = String.raw`\d+(?:\.\d+)*(?:\([a-z0-9]{1,4}\))*`;
const SECTION_REF_RE = new RegExp(String.raw`\b(Sections?)\s+(${NUM}(?:\s*(?:,|and|or|through|to|-|–)\s*(?:Section\s+)?${NUM})*)`, "g");
const ARTICLE_REF_RE = /\b(Articles?)\s+([IVXLC]+|\d+)\b(?!\()/g;
const ATTACH_REF_RE = /\b(Annex|Exhibit|Schedule|Appendix)\s+([A-Z]|\d{1,2})\b(?![-\d])/g;
const PART_REF_RE = /\b(Parts?)\s+([A-Z])\b((?:\s*(?:,|and|or|through)\s*(?:Part\s+)?[A-Z]\b)*)/g;

// "Treasury Regulations Section 1.7704-1(h)(1)", "Code Section 409A"
const LAW_BEFORE = /\b(?:Regulations?|Code|Act|Rules?|C\.?F\.?R\.?|U\.?S\.?C\.?)\s*(?:§\s*)?$/;

function isExternal(after: string): boolean {
  // "Section 2(a)(51) of the Investment Company Act", "Section 409A under the Code"
  return /^\s*(?:of|under)\s+(?:the\s+)?(?:U\.S\.\s+)?[A-Z]/.test(after);
}

// "this Section 3", "Section 5 below", "Section 3 hereof": the reference says itself that it is internal.
const INTERNAL_AFTER = /^\s*(?:below|above|hereof|hereto|herein|of this)\b/;

export function findCrossRefs(paragraphs: Paragraph[], sectionNumbers: Set<string> = new Set()): CrossRef[] {
  const wholeNumbers = [...sectionNumbers].some((n) => !n.includes(".")); // sections are numbered 1, 2, 3
  const refs: CrossRef[] = [];
  for (const p of paragraphs) {
    if (p.isHeading) continue;
    const text = p.text;
    for (const m of text.matchAll(SECTION_REF_RE)) {
      const after = text.slice((m.index ?? 0) + m[0].length);
      if (isExternal(after) || LAW_BEFORE.test(text.slice(0, m.index)) || /^-\d/.test(after)) continue;
      for (const n of m[2].matchAll(new RegExp(NUM, "g"))) {
        const full = n[0];
        const base = full.replace(/\(.*$/, "");
        if (!base.includes(".")) {
          // "Section 3(c)(7)" is usually a statute. It is internal only where this document numbers its
          // sections 1, 2, 3 and the reference says so.
          const internal = INTERNAL_AFTER.test(after) || /\bthis\s*$/i.test(text.slice(0, m.index));
          if (!wholeNumbers || !internal) continue;
        }
        const sub = full.match(/\(([a-z0-9]{1,4})\)/);
        refs.push({ kind: "section", raw: `Section ${full}`, target: base, subclause: sub ? sub[1] : null, paraIdx: p.idx });
      }
    }
    for (const m of text.matchAll(ARTICLE_REF_RE)) {
      const after = text.slice((m.index ?? 0) + m[0].length);
      if (isExternal(after)) continue;
      refs.push({ kind: "article", raw: m[0], target: articleNumber(m[2]), subclause: null, paraIdx: p.idx });
    }
    for (const m of text.matchAll(ATTACH_REF_RE)) {
      const after = text.slice((m.index ?? 0) + m[0].length);
      if (isExternal(after)) continue;
      refs.push({ kind: ATTACHMENT_KINDS[m[1].toLowerCase()], raw: m[0], target: m[2], subclause: null, paraIdx: p.idx });
    }
    for (const m of text.matchAll(PART_REF_RE)) {
      const letters = [m[2], ...Array.from((m[3] ?? "").matchAll(/\b([A-Z])\b/g), (x) => x[1])];
      for (const l of letters) refs.push({ kind: "part", raw: `Part ${l}`, target: l, subclause: null, paraIdx: p.idx });
    }
  }
  return refs;
}
