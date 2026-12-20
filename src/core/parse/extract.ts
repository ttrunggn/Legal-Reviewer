// Turns an uploaded file into a list of paragraph strings.
// DOCX: mammoth gives one paragraph per Word paragraph.
// PDF: text-based PDFs only (no OCR). Lines are re-joined into paragraphs with layout heuristics.
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

export type SourceFormat = "docx" | "pdf" | "txt";

export function detectFormat(fileName: string): SourceFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".txt") || lower.endsWith(".md")) return "txt";
  return null;
}

export async function extractParagraphs(buffer: Buffer, format: SourceFormat): Promise<{ paragraphs: string[]; warnings: string[] }> {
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
        if (/^(page\s+)?\d+(\s+of\s+\d+)?$/i.test(line)) continue; // page numbers
        lines.push(line);
      }
    }
    if (lines.join(" ").length < 200) {
      warnings.push("Very little text was found. The PDF may be scanned; OCR is not supported in this version.");
    }
    warnings.push(
      "PDF paragraphs are rebuilt from line breaks, so a paragraph boundary may occasionally be wrong. DOCX gives more reliable results.",
    );
    return { paragraphs: joinPdfLines(lines), warnings };
  }
  const paragraphs = buffer
    .toString("utf8")
    .split(/\n\s*\n|\r?\n/)
    .map(clean)
    .filter(Boolean);
  return { paragraphs, warnings };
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
  /^(Section\s+)?\d+(\.\d+)+\.?\s/,
  /^\d+\.\s+[A-Z]/,
  /^\([a-z0-9]{1,4}\)\s/,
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
      (PARA_START.some((re) => re.test(line)) && !isWrappedReference(line, prev, fullWidth)) ||
      isAllCaps(line) ||
      isAllCaps(prev) ||
      (/[.:;!?)]$/.test(prev) && prev.length < fullWidth * 0.85) ||
      /_{4,}\s*$/.test(prev);
    if (startsNew && current) {
      out.push(current);
      current = line;
    } else if (current.endsWith("-") && /^[a-z]/.test(line)) {
      current = current.slice(0, -1) + line; // re-join hyphenated words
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
