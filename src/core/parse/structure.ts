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

function titleFrom(rest: string): string {
  // "Subscription. The Investor hereby ..." -> "Subscription"
  const m = rest.match(/^([^.]{1,80}?)\.(\s|$)/);
  if (m && m[1].split(/\s+/).length <= 8) return m[1].trim();
  return rest.length <= 80 ? rest.replace(/[.:]$/, "").trim() : "";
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

  rawParagraphs.forEach((text, idx) => {
    let heading: Section | null = null;
    let m: RegExpMatchArray | null;

    if ((m = text.match(/^ARTICLE\s+([IVXLC]+|\d+)\b\.?\s*[-–—:.]?\s*(.*)$/i)) && headingLike(text, m[2])) {
      const num = articleNumber(m[1]);
      heading = {
        id: `Article ${num}`,
        kind: "article",
        number: num,
        label: `Article ${m[1]}`,
        title: m[2].trim(),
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
      heading = {
        id: `${capitalize(m[1])} ${num}`,
        kind,
        number: num,
        label: `${capitalize(m[1])} ${num}`,
        title: m[3].trim(),
        paraIdx: idx,
        parentId: null,
      };
      attachment = heading;
      article = null;
      numbered = null;
      part = null;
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
    } else if ((m = text.match(/^(?:Section\s+)?(\d+(?:\.\d+)+)\.?\s+(\S.*)$/))) {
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
    }

    if (heading) sections.push(heading);
    const innermost = numbered ?? part ?? article ?? attachment;
    paragraphs.push({
      idx,
      text,
      sectionId: innermost ? (innermost as Section).id : null,
      isHeading: !!heading && heading.kind !== "section",
    });
  });

  const definitions = findDefinitions(paragraphs);
  const crossRefs = findCrossRefs(paragraphs);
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

export function findDefinitions(paragraphs: Paragraph[]): DefinedTerm[] {
  const out: DefinedTerm[] = [];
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
      if (!first) continue;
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

function isExternal(after: string): boolean {
  // "Section 2(a)(51) of the Investment Company Act", "Section 409A under the Code"
  return /^\s*(?:of|under)\s+(?:the\s+)?(?:U\.S\.\s+)?[A-Z]/.test(after);
}

export function findCrossRefs(paragraphs: Paragraph[]): CrossRef[] {
  const refs: CrossRef[] = [];
  for (const p of paragraphs) {
    if (p.isHeading) continue;
    const text = p.text;
    for (const m of text.matchAll(SECTION_REF_RE)) {
      const after = text.slice((m.index ?? 0) + m[0].length);
      if (isExternal(after)) continue;
      for (const n of m[2].matchAll(new RegExp(NUM, "g"))) {
        const full = n[0];
        const base = full.replace(/\(.*$/, "");
        if (!base.includes(".")) continue; // "Section 3(c)(7)" style: statutory, not internal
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
