// Turns an uploaded file into a list of paragraph strings.
// DOCX: mammoth gives one paragraph per Word paragraph.
// PDF: text-based PDFs only (no OCR). Lines are re-joined into paragraphs with layout heuristics.
import { getDictionary } from "../checks/lexicon";
import mammoth from "mammoth";
import { extractText, getDocumentProxy, getResolvedPDFJS } from "unpdf";

export type SourceFormat = "docx" | "pdf" | "txt";

export function detectFormat(fileName: string): SourceFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".txt") || lower.endsWith(".md")) return "txt";
  return null;
}

export interface Extracted {
  paragraphs: string[];
  warnings: string[];
  picturePages?: number[]; // pages of a PDF that hold a picture and no text
}

export async function extractParagraphs(buffer: Buffer, format: SourceFormat): Promise<Extracted> {
  const warnings: string[] = [];
  if (format === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    const paragraphs = result.value.split(/\n+/).map(clean).filter(Boolean);
    warnings.push(...result.messages.filter((m) => m.type === "warning").map((m) => `DOCX: ${m.message}`));
    if (paragraphs.length > 0 && !paragraphs.some((p) => /^\d+(\.\d+)+\s/.test(p))) {
      warnings.push(
        "No typed section numbers were found. If the document uses Word automatic numbering, section numbers are not visible to the parser yet, so numbering and cross-reference checks may be incomplete.",
      );
    }
    return { paragraphs, warnings };
  }
  if (format === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    const lines: string[] = [];
    for (const page of pages) {
      for (const raw of page.split("\n")) {
        const line = clean(raw);
        if (!line) continue;
        if (isPageNumber(line)) continue;
        lines.push(line);
      }
    }
    if (lines.join(" ").length < 200) {
      warnings.push("Very little text was found. The PDF may be scanned; OCR is not supported in this version.");
    }
    warnings.push(
      "PDF paragraphs are rebuilt from line breaks, so a paragraph boundary may occasionally be wrong. DOCX gives more reliable results.",
    );
    const picturePages = await pagesWithOnlyPictures(pdf, pages);
    return { paragraphs: joinPdfLines(lines), warnings, ...(picturePages.length > 0 ? { picturePages } : {}) };
  }
  const paragraphs = buffer
    .toString("utf8")
    .split(/\n\s*\n|\r?\n/)
    .map(clean)
    .filter(Boolean);
  return { paragraphs, warnings };
}

// A page with no text can be blank on purpose. One that draws a picture is most likely a scan, and what it
// says has not been read.
async function pagesWithOnlyPictures(pdf: Awaited<ReturnType<typeof getDocumentProxy>>, pages: string[]): Promise<number[]> {
  const out: number[] = [];
  const { OPS } = await getResolvedPDFJS();
  const pictures = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  for (const [n, text] of pages.entries()) {
    if (text.replace(/\s/g, "").length > 20) continue; // a page number or a stamp is not the page's text
    const list = await (await pdf.getPage(n + 1)).getOperatorList();
    if (list.fnArray.some((f) => pictures.has(f))) out.push(n + 1);
  }
  return out;
}

// "12", "Page 3 of 40", "- 7 -", "- iv -", "A - 1", "B-2", "S-14"
export function isPageNumber(line: string): boolean {
  return (
    /^(?:page\s+)?\d+(?:\s+of\s+\d+)?$/i.test(line) ||
    /^[-–—]\s*(?:\d{1,3}|[ivxl]{1,6})\s*[-–—]$/i.test(line) ||
    /^[A-Z]{1,2}\s?[-–—]\s?\d{1,3}$/.test(line)
  );
}

function clean(s: string): string {
  return s
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

// A new paragraph starts at a heading, a numbered clause, a definition, a check box line,
// or after a line that ends a sentence and is clearly shorter than a full line.
const PARA_START = [
  /^(ARTICLE|ANNEX|EXHIBIT|SCHEDULE|APPENDIX|PART)\s+[A-Z0-9IVXLC]+\b(?!\s+[a-z])/i,
  /^(Section\s+)?\d+(\.\d+)+\.?\s(?![a-z])/,
  /^Section\s+\d+\.\s+[A-Z]/,
  /^[•●▪]\s/,
  /^\d+\.\s+[A-Z]/,
  /^\((?:[a-z0-9]{1,4}|[A-Z])\)\s/,
  /^["“][A-Z][^"”]{0,80}["”]\s+(means|has|shall|refers|includes)/,
  /^\[\s?\]/,
  /^(Question|Item|Q)\s*\d+[.:)]\s/, // questionnaire items
];

// A mixed-case line such as "Exhibit B." right after a full line that did not end a sentence
// is the end of that sentence wrapped onto a new line, not a heading.
function isWrappedReference(line: string, prev: string, fullWidth: number): boolean {
  return (
    /^(Article|Annex|Exhibit|Schedule|Appendix|Part)\s/.test(line) &&
    !isAllCaps(line) &&
    prev.length >= fullWidth * 0.8 &&
    !/[.:;!?)]$/.test(prev)
  );
}

// A full line that stops in the middle of a sentence, then "(iii) is not a banking entity ...": the clause
// was wrapped at that point. Items of a list start after a full stop, a colon, a semicolon or "; and".
function isWrappedClause(line: string, prev: string, fullWidth: number): boolean {
  return /^\([a-zA-Z0-9]{1,4}\)\s/.test(line) && prev.length >= fullWidth * 0.8 && !/(?:[.:;?!)”"]|[;,]\s(?:and|or))$/.test(prev);
}

// "Qualified Purchaser Questionnaire" on a line of its own, then a sentence: a title, not the start of the sentence.
function isTitleLine(line: string, fullWidth: number): boolean {
  const words = line.split(/\s+/);
  return (
    line.length < fullWidth * 0.6 &&
    words.length >= 2 &&
    !/[.,:;_-]$/.test(line) &&
    words.every((w) => /^(?:of|and|the|for|to|or|as|in|by|with)$/.test(w) || /^[A-Z(“"][\w’'&/.,)”"-]*$/.test(w))
  );
}

// "participant-" / "directed" and "forms-" / "instructions" keep the hyphen: two words, and no such single word.
function keepsHyphen(before: string, line: string): boolean {
  const [first, second] = [before.match(/([A-Za-z]+)-$/)?.[1].toLowerCase(), line.match(/^[a-z]+/)?.[0]];
  const words = getDictionary();
  return !!first && !!second && !words.has(first + second) && words.has(first) && words.has(second);
}

export function joinPdfLines(lines: string[]): string[] {
  if (lines.length === 0) return [];
  const sorted = lines.map((l) => l.length).sort((a, b) => a - b);
  const fullWidth = sorted[Math.floor(sorted.length * 0.9)] || 80;
  const out: string[] = [];
  let current = "";
  let prev = "";
  for (const line of lines) {
    const startsNew =
      current === "" ||
      (PARA_START.some((re) => re.test(line)) && !isWrappedReference(line, prev, fullWidth) && !isWrappedClause(line, prev, fullWidth)) ||
      isAllCaps(line) ||
      isAllCaps(prev) ||
      (current === prev && isTitleLine(prev, fullWidth) && /^[A-Z(“"]/.test(line)) ||
      (/[.:;!?)]$/.test(prev) && prev.length < fullWidth * 0.85) ||
      /_{4,}\s*$/.test(prev);
    if (startsNew && current) {
      out.push(current);
      current = line;
    } else if (current.endsWith("-") && /^[a-z]/.test(line)) {
      current = (keepsHyphen(current, line) ? current : current.slice(0, -1)) + line; // re-join a word split over two lines
    } else {
      current = current ? `${current} ${line}` : line;
    }
    prev = line;
  }
  if (current) out.push(current);
  return out;
}

function isAllCaps(s: string): boolean {
  const letters = s.replace(/[^A-Za-z]/g, "");
  return letters.length >= 4 && letters === letters.toUpperCase() && s.length < 90;
}
