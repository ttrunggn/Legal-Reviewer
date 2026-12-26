// One of several boxes to tick, and a sentence in it that breaks off after "either".
import type { DocModel, Paragraph } from "../../../types";

const TO_MARK = /\b(?:tick|check|mark|initial|select|choose|circle|place an?\s+["“']?[xX✓])/i;
const BOX_START = /^\s*(?:☐|□|\[\s{0,3}\]|\(\s{1,3}\)|_{2,}|o\s+(?=[A-Z]))/;

export const EITHER = /\beither\b/i;

// The words after an "either" that has no "or".
export function loneEither(text: string): string[] {
  return Array.from(text.matchAll(/\beither\s+(?!of\b|case\b|party\b|event\b|way\b|side\b|spouse\b|such\b)(\S+(?:\s+\S+){0,5})/gi)).flatMap(
    (m) => {
      const rest = text.slice(m.index);
      return /\bor\b/i.test(rest) || /\bor\s*$/i.test(text.slice(0, m.index)) || /[:;—–-]\s*$/.test(rest) ? [] : [m[0]];
    },
  );
}

// A paragraph an investor ticks: it starts with a box, or an instruction to tick stands just above it.
export function isOption(doc: DocModel, p: Paragraph): boolean {
  if (BOX_START.test(p.text)) return true;
  // In a PDF the instruction and its boxes often run together: "Tick Box 1 or Box 2 ..."
  if (TO_MARK.test(p.text) && /\b(?:box(?:es)?|one of the following|as appropriate)\b/i.test(p.text)) return true;
  for (let i = p.idx - 1; i >= Math.max(0, p.idx - 5); i--) {
    const t = doc.paragraphs[i].text;
    if (TO_MARK.test(t) && /\b(?:box(?:es)?|one|following|below|appropriate|appl(?:y|ies|icable))\b|:\s*$/i.test(t)) return true;
    if (doc.paragraphs[i].isHeading && !TO_MARK.test(t)) return false;
  }
  return false;
}
