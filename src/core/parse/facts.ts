// Extracts business facts (amounts, dates, rates, governing law) with clause anchors,
// plus the form elements (check boxes, blanks) that an online form will need.
import type { DocType, Fact, FactConcept, FormElement, Paragraph } from "../types";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DATE_RE = new RegExp(
  String.raw`\b(?:(${MONTHS.join("|")})\s+(\d{1,2}),?\s+(\d{4})|(\d{1,2})\s+(${MONTHS.join("|")}),?\s+(\d{4})|(\d{4})-(\d{2})-(\d{2}))\b`,
  "gi",
);
const MONEY_RE =
  /(?:US\$|U\.S\.\s?\$|\$|USD\s?|EUR\s?|€|£)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(\s?(?:million|billion|thousand|m\b|mm\b))?/gi;
const PERCENT_RE = /(\[[^\]]{0,6}\]|\d+(?:\.\d+)?)\s?(?:%|percent\b|per cent\b)/gi;

export function normalizeDate(m: RegExpMatchArray): string {
  const pad = (n: string | number) => String(n).padStart(2, "0");
  if (m[1]) return `${m[3]}-${pad(MONTHS.indexOf(m[1].toLowerCase()) + 1)}-${pad(m[2])}`;
  if (m[5]) return `${m[6]}-${pad(MONTHS.indexOf(m[5].toLowerCase()) + 1)}-${pad(m[4])}`;
  return `${m[7]}-${m[8]}-${m[9]}`;
}

export function normalizeMoney(m: RegExpMatchArray): string {
  let n = Number(m[1].replace(/,/g, ""));
  const unit = (m[2] ?? "").trim().toLowerCase();
  if (unit === "million" || unit === "m" || unit === "mm") n *= 1_000_000;
  if (unit === "billion") n *= 1_000_000_000;
  if (unit === "thousand") n *= 1_000;
  return String(n);
}

export function sentences(text: string): string[] {
  // Split on sentence ends that are not abbreviations like "U.S." or "L.P.".
  return text.split(/(?<=[.;!?])\s+(?=[A-Z(\["“])/).filter(Boolean);
}

interface FactRule {
  concept: FactConcept;
  trigger: RegExp;
  extract: (sentence: string, triggerIndex: number) => { value: string; normalized: string } | null;
}

function firstAfter(re: RegExp, s: string, from: number, norm: (m: RegExpMatchArray) => string) {
  const all = Array.from(s.matchAll(new RegExp(re.source, re.flags)));
  const pick = all.find((m) => (m.index ?? 0) >= from) ?? all[0];
  return pick ? { value: pick[0].trim(), normalized: norm(pick) } : null;
}

const FACT_RULES: FactRule[] = [
  {
    concept: "minimum-commitment",
    trigger: /\bminimum\s+(?:capital\s+)?(?:commitment|subscription|investment)/i,
    extract: (s, i) => firstAfter(MONEY_RE, s, i, normalizeMoney),
  },
  {
    concept: "final-closing-date",
    trigger: /\bFinal Closing\b/,
    extract: (s, i) => firstAfter(DATE_RE, s, i, normalizeDate),
  },
  {
    concept: "management-fee",
    trigger: /\bmanagement fee\b/i,
    extract: (s, i) => firstAfter(PERCENT_RE, s, i, (m) => (m[1].startsWith("[") ? "unfilled" : String(Number(m[1])))),
  },
  {
    concept: "governing-law",
    trigger: /\bgoverned by\b/i,
    extract: (s) => {
      const m = s.match(/laws of (?:the )?(?:State of |Commonwealth of )?((?:[A-Z][a-zA-Z]+)(?:\s(?:of\s)?[A-Z][a-zA-Z]+){0,3})/);
      return m ? { value: m[1], normalized: m[1].toLowerCase().replace(/^the /, "") } : null;
    },
  },
  {
    concept: "drawdown-notice-days",
    trigger: /\b(?:Drawdown Notice|capital call|Capital Call Notice|call notice)\b/i,
    extract: (s) => {
      // "fifteen (15) Business Days" or "10 Business Days", without the words before ("no less than 10").
      const m = s.match(/\b(?:\w+\s\((\d{1,3})\)|(\d{1,3}))\s+(Business Days|business days|calendar days|days)\b/);
      return m
        ? { value: m[0], normalized: `${m[1] ?? m[2]} ${m[3].toLowerCase().startsWith("business") ? "business days" : "days"}` }
        : null;
    },
  },
  {
    concept: "fiscal-year-end",
    trigger: /\bfiscal year\b/i,
    extract: (s, i) => {
      const m = s
        .slice(i)
        .match(
          /\b(?:end(?:s|ing)? on|ending)\s+((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2})/,
        );
      return m ? { value: m[1], normalized: m[1].toLowerCase() } : null;
    },
  },
];

export function extractFacts(paragraphs: Paragraph[]): Fact[] {
  const facts: Fact[] = [];
  for (const p of paragraphs) {
    for (const sentence of sentences(p.text)) {
      for (const rule of FACT_RULES) {
        const t = sentence.match(rule.trigger);
        if (!t) continue;
        const v = rule.extract(sentence, t.index ?? 0);
        if (v) facts.push({ concept: rule.concept, ...v, paraIdx: p.idx, sectionId: p.sectionId, quote: sentence });
      }
    }
  }
  return facts;
}

export function extractFormElements(paragraphs: Paragraph[]): FormElement[] {
  const out: FormElement[] = [];
  for (const p of paragraphs) {
    const boxes = p.text.split(/\[\s?\]/);
    if (boxes.length > 1) {
      for (const label of boxes.slice(1)) {
        out.push({ kind: "checkbox", label: label.trim().slice(0, 120), paraIdx: p.idx, sectionId: p.sectionId });
      }
    }
    for (const m of p.text.matchAll(/([A-Z][^:_\[\]]{0,60}):\s*_{4,}/g)) {
      out.push({ kind: "blank", label: m[1].trim(), paraIdx: p.idx, sectionId: p.sectionId });
    }
  }
  return out;
}

export function detectDocType(paragraphs: Paragraph[]): DocType {
  const head = paragraphs
    .slice(0, 8)
    .map((p) => p.text)
    .join(" ");
  const all = paragraphs.map((p) => p.text).join(" ");
  if (/side letter/i.test(head)) return "side-letter";
  if (/subscription agreement|subscription booklet|hereby (?:irrevocably )?subscribes|investor questionnaire/i.test(all))
    return "subscription-agreement";
  return "generic";
}
