// Wording checks: spelling, repeated words, placeholders, words vs figures, vague wording.
import { isOption, loneEither } from "./options";
import type { DocModel, Issue } from "../../../types";
import { COMMON_MISSPELLINGS, getDictionary } from "../../lexicon";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz";
function edits1(word: string): string[] {
  const out: string[] = [];
  for (let i = 0; i <= word.length; i++) {
    const a = word.slice(0, i);
    const b = word.slice(i);
    if (b) out.push(a + b.slice(1)); // deletion
    if (b.length > 1) out.push(a + b[1] + b[0] + b.slice(2)); // transposition
    for (const c of ALPHABET) {
      if (b) out.push(a + c + b.slice(1)); // substitution
      out.push(a + c + b); // insertion
    }
  }
  return out;
}

// Best suggestion first. A dropped or added double letter is the most likely slip ("commited" is "committed",
// not "commuted"), then a word this document uses more often, then a word that starts with the same letter.
const undouble = (word: string) => word.replace(/(.)\1+/g, "$1");
function rankCandidates(word: string, candidates: string[], freq: Map<string, number>): string[] {
  const doubling = (c: string) => Number(undouble(c) === undouble(word));
  const sameStart = (c: string) => Number(c[0] === word[0]);
  return [...candidates].sort(
    (a, b) => doubling(b) - doubling(a) || (freq.get(b) ?? 0) - (freq.get(a) ?? 0) || sameStart(b) - sameStart(a),
  );
}

export const spelling: CheckDef = {
  id: "R-SPELL",
  pack: "core",
  name: "Spelling",
  description:
    "Flags known misspellings, and words that are not in an English dictionary but are one letter away from a word that is (or from a word used elsewhere in the document). Unknown words with no close match, such as names and jargon, are left alone.",
  categories: ["typo"],
  run: ({ doc }) => {
    const dict = getDictionary();
    const freq = new Map<string, number>();
    for (const p of doc.paragraphs) for (const w of p.text.toLowerCase().match(/[a-z]+/g) ?? []) freq.set(w, (freq.get(w) ?? 0) + 1);
    const issues: (Issue | null)[] = [];
    const seen = new Set<string>();
    for (const p of doc.paragraphs) {
      const text = p.text.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/g, (link) => " ".repeat(link.length)); // web and email addresses
      for (const m of text.matchAll(/(?<![A-Za-z0-9\-'’])[A-Za-z]{4,}(?![A-Za-z0-9\-])/g)) {
        const word = m[0];
        const lower = word.toLowerCase();
        if (seen.has(lower)) continue;
        if (word === word.toUpperCase()) continue; // acronyms
        let fix: string | undefined = COMMON_MISSPELLINGS[lower];
        if (!fix) {
          if (dict.has(lower) || (freq.get(lower) ?? 0) > 2) continue;
          const capitalized = word[0] === word[0].toUpperCase();
          const candidates = edits1(lower).filter(
            (c) => c !== lower && c.length >= 4 && (capitalized ? (freq.get(c) ?? 0) >= 2 : dict.has(c)),
          );
          if (candidates.length === 0) continue;
          fix = rankCandidates(lower, candidates, freq)[0];
        }
        seen.add(lower);
        const replacement = word[0] === word[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
        issues.push(
          makeIssue(doc, {
            ruleId: "R-SPELL",
            category: "typo",
            basis: "A",
            severity: "S3",
            resolution: "auto-fix",
            title: `Possible misspelling: "${word}"`,
            description: `"${word}" in ${sectionLabel(doc, p.sectionId)} is probably a misspelling of "${replacement}".`,
            evidence: [{ paraIdx: p.idx, quote: word }],
            suggestion: `Replace "${word}" with "${replacement}".`,
            fix: { paraIdx: p.idx, find: word, replace: replacement },
            confidence: COMMON_MISSPELLINGS[lower] ? 0.95 : 0.7,
          }),
        );
      }
    }
    issues.push(...letterForDigit(doc));
    return compact(issues);
  },
};

// "Rule 2a51-l(g)(4)" where the same document has "Rule 2a51-1": the letter l typed for the digit 1.
function letterForDigit(doc: DocModel): (Issue | null)[] {
  const refs = (text: string) => Array.from(text.matchAll(/(?<![\w-])\d+[a-z]?\d*(?:-[\dl]+)?(?:\([a-zA-Z0-9]{1,4}\))*/g));
  const all = new Set(doc.paragraphs.flatMap((p) => refs(p.text).map((m) => m[0])));
  const starts = (ref: string) => [...all].some((x) => x === ref || x.startsWith(`${ref}(`));
  const seen = new Set<string>();
  return doc.paragraphs.flatMap((p) =>
    refs(p.text).map((m) => {
      const at = m[0].match(/^(\d+[a-z]?\d*)-l(?=\(|$)|^(\d+(?:\([a-z0-9]{1,4}\))+)\(l\)/);
      if (!at || seen.has(at[0])) return null;
      const wrong = at[0];
      const right = at[1] ? `${at[1]}-1` : `${at[2]}(1)`;
      // "(l)" is also a clause letter: say something only where "(1)" is used elsewhere and "(k)" is not.
      if (!starts(right) || (at[2] && starts(`${at[2]}(k)`))) return null;
      seen.add(wrong);
      return makeIssue(doc, {
        ruleId: "R-SPELL",
        category: "typo",
        basis: "A",
        severity: "S3",
        resolution: "auto-fix",
        title: `Letter l typed for the digit 1: "${wrong}"`,
        description: `"${wrong}" in ${sectionLabel(doc, p.sectionId)} has the letter l where the document elsewhere has "${right}".`,
        evidence: [{ paraIdx: p.idx, quote: m[0] }],
        suggestion: `Replace "${wrong}" with "${right}".`,
        fix: { paraIdx: p.idx, find: wrong, replace: right },
        confidence: 0.85,
      });
    }),
  );
}

export const repeatedWords: CheckDef = {
  id: "R-REPEAT",
  pack: "core",
  name: "Repeated or swapped word",
  description:
    "Finds the same word typed twice in a row ('the the', 'or (ii) or'), and an article followed by a word it cannot stand before ('registered an as adviser').",
  categories: ["typo"],
  run: ({ doc }) => [
    ...slips(doc),
    ...compact(
      doc.paragraphs.flatMap((p) =>
        Array.from(p.text.matchAll(/\b([A-Za-z]+)\s+\1\b/gi))
          .filter((m) => !["that", "had"].includes(m[1].toLowerCase()))
          .map((m) =>
            makeIssue(doc, {
              ruleId: "R-REPEAT",
              category: "typo",
              basis: "A",
              severity: "S3",
              resolution: "auto-fix",
              title: `Repeated word: "${m[0]}"`,
              description: `"${m[0]}" in ${sectionLabel(doc, p.sectionId)} repeats a word.`,
              evidence: [{ paraIdx: p.idx, quote: m[0] }],
              suggestion: `Replace "${m[0]}" with "${m[1]}".`,
              fix: { paraIdx: p.idx, find: m[0], replace: m[1] },
              confidence: 0.95,
            }),
          ),
      ),
    ),
  ],
};

// "or (ii) or a plan": the connector on both sides of the number. "registered an as adviser": two words swapped.
function slips(doc: DocModel): Issue[] {
  const at = (p: { idx: number; sectionId: string | null }, quote: string, title: string, why: string) =>
    makeIssue(doc, {
      ruleId: "R-REPEAT",
      category: "typo",
      basis: "A",
      severity: "S3",
      resolution: "reviewer",
      title: `${title}: "${quote}"`,
      description: `"${quote}" in ${sectionLabel(doc, p.sectionId)} ${why}`,
      evidence: [{ paraIdx: p.idx, quote }],
      suggestion: "Correct the wording, or ask the sender if a word is missing.",
      confidence: 0.85,
    });
  return compact(
    doc.paragraphs.flatMap((p) => [
      ...Array.from(p.text.matchAll(/\b(or|and)\s+\([a-zA-Z0-9]{1,4}\)\s+\1\b/g), (m) =>
        at(p, m[0], "Repeated word", `has "${m[1]}" twice.`),
      ),
      ...Array.from(p.text.matchAll(/(?<=[a-z,] )(?:a|an|the)\s+(?:as|of|to|and|or|by|with|shall|is|are|from)(?=\s+[a-z])/g), (m) =>
        at(p, m[0], "Word missing or swapped", "does not read as a sentence: a word is missing, or two words changed places."),
      ),
    ]),
  );
}

const PLACEHOLDER_RE =
  /\[(?:\s*[●•*]+\s*|\s*[●•*]*\s*(?:TBD|TBC|TBA)\s*|INSERT[^\]]{0,60}|NAME[^\]]{0,30}|DATE[^\]]{0,20}|AMOUNT[^\]]{0,20}|_{2,}|X{2,}|\?+|(?:Drafting )?Note:[^\]]{0,160})\]|\b(?:TBD|TBC)\b|<<[^>]{1,40}>>/gi;

// Other blanks are written as a bare description in brackets: [RATE], [FUND NAME], [percentage], [$●].
// Bracketed text is also normal in these documents ([Signature page follows], [Reserved], [LPA], [ ] Yes),
// so only two shapes count: words in capitals with at least one ordinary English word, or a single
// word that names a value to fill in.
const BRACKET_RE = /\[([^[\]]{2,60})\]/g;
const MARK_BLANK_RE = /^(?:US|C|A)?[$€£]?\s*(?:[●•*]+|_{2,}|X{2,}|\?+)\s*%?$/;
const VALUE_WORD_RE =
  /^(?:rate|percentage|percent|number|amount|price|fee|address|jurisdiction|state|country|currency|period|day|month|year|e-?mail|phone)$/i;
// Page notes, form instructions and references, and fields the investor fills in.
const NORMAL_BRACKET_RE =
  /^(?:intentionally|reserved|omitted|deleted|redacted|signature|remainder|rest of|end of|page|balance|space|seal|logo|execution|conformed|copy|confidential|draft|yes|no|check|tick|select|circle|choose|please|print|initial|if|optional|see|attach|continued|schedule|exhibit|annex|appendix|section|article|part)\b|\b(?:follows?|blank|omitted|investor|subscriber|signatory|signature)\b/i;

export function isBracketedBlank(inner: string): boolean {
  const text = inner.trim();
  if (MARK_BLANK_RE.test(text)) return true;
  if (NORMAL_BRACKET_RE.test(text)) return false;
  if (VALUE_WORD_RE.test(text)) return true;
  if (!/^[A-Z][A-Z0-9 ,/&'’.-]*$/.test(text)) return false;
  const dict = getDictionary();
  return (text.match(/[A-Z]{4,}/g) ?? []).some((w) => dict.has(w.toLowerCase()));
}

// Placeholders in a paragraph, in order. The two patterns can both match [DATE]; it counts once.
function findPlaceholders(text: string): string[] {
  const at = new Map<number, string>();
  for (const m of text.matchAll(BRACKET_RE)) if (isBracketedBlank(m[1])) at.set(m.index, m[0]);
  for (const m of text.matchAll(PLACEHOLDER_RE)) at.set(m.index, m[0]);
  return [...at].sort((a, b) => a[0] - b[0]).map(([, found]) => found);
}

export const placeholders: CheckDef = {
  id: "R-PLACEHOLDER",
  pack: "core",
  name: "Unfilled placeholder or drafting note",
  description:
    "Finds drafting placeholders left in the text, such as [●], [TBD], [INSERT DATE], [RATE] or [Note: ...]. Fill-in blanks meant for the investor (Name: ____) and check boxes [ ] are form fields and are not flagged.",
  categories: ["placeholder"],
  run: ({ doc }) =>
    compact(
      doc.paragraphs.flatMap((p) =>
        findPlaceholders(p.text).map((found) =>
          makeIssue(doc, {
            ruleId: "R-PLACEHOLDER",
            category: "placeholder",
            basis: "A",
            severity: "S1",
            resolution: "counsel",
            title: `Unfilled placeholder "${found}"`,
            description: `${sectionLabel(doc, p.sectionId)} still contains "${found}". The online form needs the final value.`,
            evidence: [{ paraIdx: p.idx, quote: found }],
            suggestion: "Obtain the final value from the fund or its counsel.",
            counselQuestion: `${sectionLabel(doc, p.sectionId)} still has a blank to fill in: "${found}". What should it say?`,
            confidence: 0.95,
          }),
        ),
      ),
    ),
};

// ---------- amounts written in words and figures ----------

const SMALL: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const SCALE: Record<string, number> = { hundred: 100, thousand: 1_000, million: 1_000_000, billion: 1_000_000_000 };
const NUMBER_WORD = String.raw`(?:${[...Object.keys(SMALL), ...Object.keys(SCALE), "and", "point"].join("|")})`;

export function wordsToNumber(words: string): number | null {
  let total = 0;
  let current = 0;
  let any = false;
  const tokens = words
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "and") continue;
    if (t === "point") {
      // "one point five million"
      const d = SMALL[tokens[i + 1]];
      if (d === undefined) return null;
      current += d / 10;
      i++;
      continue;
    }
    if (t in SMALL) {
      current += SMALL[t];
      any = true;
    } else if (t === "hundred") {
      current = (current || 1) * 100;
      any = true;
    } else if (t in SCALE) {
      total += (current || 1) * SCALE[t];
      current = 0;
      any = true;
    } else return null;
  }
  return any ? Math.round((total + current) * 100) / 100 : null;
}

const WORDS_FIGURES_RE = new RegExp(
  String.raw`\b((?:${NUMBER_WORD}[\s-]+){0,8}${NUMBER_WORD})\s+(?:(U\.S\.|US|United States)\s+)?(dollars|percent|per cent|days|business days|calendar days|months|years)?\s*\(\s*((?:US\$|U\.S\.\s?\$|\$|USD\s?)?\s?[\d,]+(?:\.\d+)?)\s*(%|percent)?\s*\)`,
  "gi",
);

export const wordsVsFigures: CheckDef = {
  id: "R-AMOUNT",
  pack: "core",
  name: "Amount in words does not match amount in figures",
  description:
    "Compares numbers written twice, such as 'five million U.S. dollars (US$500,000)' or 'ten (10) Business Days', and flags any mismatch. Which one is right is a question for counsel.",
  categories: ["amount-mismatch"],
  run: ({ doc }) =>
    compact(
      doc.paragraphs.flatMap((p) =>
        Array.from(p.text.matchAll(WORDS_FIGURES_RE)).map((m) => {
          const inWords = wordsToNumber(m[1]);
          const inFigures = Number(m[4].replace(/[^\d.]/g, ""));
          if (inWords === null || Number.isNaN(inFigures) || inWords === inFigures) return null;
          return makeIssue(doc, {
            ruleId: "R-AMOUNT",
            category: "amount-mismatch",
            basis: "B",
            severity: "S1",
            resolution: "counsel",
            title: `Words and figures disagree: "${m[0].trim()}"`,
            description: `In ${sectionLabel(doc, p.sectionId)} the words say ${inWords.toLocaleString("en-US")} but the figures say ${inFigures.toLocaleString("en-US")}. The online form needs the right one.`,
            evidence: [{ paraIdx: p.idx, quote: m[0].trim() }],
            suggestion: "Ask counsel which amount is intended and correct the other.",
            counselQuestion: `${sectionLabel(doc, p.sectionId)} reads "${m[0].trim()}". Is the intended amount ${inWords.toLocaleString("en-US")} or ${inFigures.toLocaleString("en-US")}?`,
            confidence: 0.95,
          });
        }),
      ),
    ),
};

// ---------- vague wording ----------

const VAGUE_TIME =
  /\b(within a reasonable (?:time|period)(?: of time)?|promptly|as soon as (?:reasonably )?practicable|in a timely manner|without undue delay|forthwith)\b/i;
const MONEY_OBLIGATION =
  /\b(?:shall|must|will|agrees? to|is required to|fails? to)\b[^.;]{0,80}\b(?:pay|fund|contribute|wire|remit|make (?:any |each |a )?(?:payment|capital contribution))/i;

// The vague word belongs to the payment: same clause, close by. "told promptly" in a sentence that also
// speaks of paying is not a payment deadline.
function isPayment(sentence: string, v: RegExpMatchArray): boolean {
  const at = v.index!;
  const start = Math.max(...["(", ")", ";"].map((c) => sentence.lastIndexOf(c, at))) + 1;
  const ends = ["(", ")", ";"].map((c) => sentence.indexOf(c, at)).filter((i) => i !== -1);
  const clause = sentence.slice(start, ends.length ? Math.min(...ends) : undefined);
  const money = clause.match(MONEY_OBLIGATION);
  if (!money) return false;
  const [from, to] = [start + money.index!, start + money.index! + money[0].length];
  return at + v[0].length >= from - 60 && at <= to + 160;
}

export const vagueWording: CheckDef = {
  id: "R-VAGUE",
  pack: "core",
  name: "Vague deadline or ambiguous connector",
  description:
    "Flags payment or funding obligations whose deadline is vague ('within a reasonable time', 'promptly'), the connector 'and/or', and 'either' with no 'or' after it.",
  categories: ["ambiguity"],
  run: ({ doc }) => {
    const issues: (Issue | null)[] = [];
    for (const p of doc.paragraphs) {
      for (const sentence of p.text.split(/(?<=[.;])\s+/)) {
        const v = sentence.match(VAGUE_TIME);
        if (v && isPayment(sentence, v)) {
          issues.push(
            makeIssue(doc, {
              ruleId: "R-VAGUE",
              category: "ambiguity",
              basis: "C",
              severity: "S2",
              resolution: "counsel",
              title: `Vague deadline for a payment obligation: "${v[0]}"`,
              description: `${sectionLabel(doc, p.sectionId)} ties a payment obligation to "${v[0]}". The form and any reminders need a concrete date or number of days.`,
              evidence: [{ paraIdx: p.idx, quote: v[0] }],
              suggestion: "Ask counsel whether a fixed period (for example, a number of Business Days) is intended.",
              counselQuestion: `${sectionLabel(doc, p.sectionId)} uses "${v[0]}" for a payment obligation. Is a specific number of days intended?`,
              confidence: 0.7,
            }),
          );
        }
      }
      // "is either an individual.": "either" with no "or" after it.
      for (const quote of loneEither(p.text)) {
        if (doc.docType === "subscription-agreement" && isOption(doc, p)) continue; // a box: S-ANSWERS reports it as blocking
        issues.push(
          makeIssue(doc, {
            ruleId: "R-VAGUE",
            category: "ambiguity",
            basis: "B",
            severity: "S2",
            resolution: "counsel",
            title: `"either" with no second choice in ${sectionLabel(doc, p.sectionId)}`,
            description: `${sectionLabel(doc, p.sectionId)} says "${quote}" but gives no "or". Words may be missing, so it is unclear what an investor confirms here.`,
            evidence: [{ paraIdx: p.idx, quote }],
            suggestion: "Ask counsel for the full sentence before building this option in the form.",
            counselQuestion: `${sectionLabel(doc, p.sectionId)} says "${quote}" with no second choice. What is the missing alternative?`,
            confidence: 0.75,
          }),
        );
      }
    }
    const slashes = doc.paragraphs.flatMap((p) => Array.from(p.text.matchAll(/\band\/or\b/gi), (m) => ({ paraIdx: p.idx, quote: m[0] })));
    if (slashes.length > 0) {
      const places = Array.from(new Set(slashes.map((e) => sectionLabel(doc, doc.paragraphs[e.paraIdx].sectionId))));
      issues.push(
        makeIssue(doc, {
          ruleId: "R-VAGUE",
          category: "ambiguity",
          basis: "C",
          severity: "S3",
          resolution: "reviewer",
          title: slashes.length === 1 ? `"and/or" in ${places[0]}` : `"and/or" in ${slashes.length} places`,
          description: `"and/or" can be read as either "and" or "or"${slashes.length === 1 ? "" : ` (${places.join(", ")})`}. Usually harmless, but worth a note where it allocates rights or obligations.`,
          evidence: slashes.slice(0, 5),
          suggestion: 'Consider "A or B, or both" for clarity.',
          confidence: 0.6,
        }),
      );
    }
    return compact(issues);
  },
};
