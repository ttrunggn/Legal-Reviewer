// Defined-term checks: undefined, unused, duplicate, wrong case.
import type { DefinedTerm, DocModel, Issue } from "../../../types";
import { PROPER_NOUN_ALLOWLIST, STRUCTURAL_WORDS } from "../../lexicon";
import { compact, levenshtein, makeIssue, sectionLabel, type CheckDef } from "../../util";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function termVariants(term: string): string[] {
  const v = [term];
  if (/(s|x|ch|sh)$/.test(term)) v.push(term + "es");
  else if (/[^aeiou]y$/.test(term)) v.push(term.slice(0, -1) + "ies");
  else v.push(term + "s");
  return v;
}

// Regex that finds a defined term with plural / possessive forms, case-sensitive, whole words.
export function termRegex(term: string): RegExp {
  const alts = termVariants(term).map(esc).join("|");
  return new RegExp(String.raw`(?<![A-Za-z])(?:${alts})(?:['’]s?)?(?![A-Za-z])`, "g");
}

function knownNames(doc: DocModel): Set<string> {
  const known = new Set<string>();
  for (const d of doc.definitions) for (const v of termVariants(d.term)) known.add(v);
  for (const s of doc.sections) {
    if (!s.title) continue;
    const t = s.title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    known.add(t);
    known.add(s.title);
  }
  for (const n of PROPER_NOUN_ALLOWLIST) known.add(n);
  return known;
}

const DETERMINER_WORDS = [
  "the",
  "this",
  "that",
  "such",
  "any",
  "each",
  "every",
  "all",
  "its",
  "their",
  "his",
  "her",
  "our",
  "your",
  "a",
  "an",
  "no",
  "per",
  "said",
  "other",
  "which",
  "whose",
  "these",
  "those",
];
// Determiners match in either case ("the" / "The"); the phrase after them must be capitalized.
const DETERMINER = `(?:${DETERMINER_WORDS.map((w) => `[${w[0]}${w[0].toUpperCase()}]${w.slice(1)}`).join("|")})`;
const CAP_WORD = String.raw`[A-Z][a-zA-Z\-]*[a-z][a-zA-Z\-]*`; // capitalized, not an all-caps acronym
const PHRASE = String.raw`${CAP_WORD}(?:\s+(?:of\s+|and\s+|for\s+)?${CAP_WORD}){0,4}`;
const AFTER_DET_RE = new RegExp(String.raw`\b${DETERMINER}\s+(${PHRASE})`, "g");
const POSSESSIVE_RE = new RegExp(String.raw`\b[A-Z][a-zA-Z]+['’]s\s+(${PHRASE})`, "g");

// Splits a phrase into known units (defined terms, names); returns the uncovered runs.
function uncoveredRuns(phrase: string, known: Set<string>): string[] {
  const words = phrase.split(/\s+/);
  const runs: string[] = [];
  let i = 0;
  let current: string[] = [];
  while (i < words.length) {
    let matched = 0;
    for (let j = words.length; j > i; j--) {
      const candidate = words
        .slice(i, j)
        .join(" ")
        .replace(/['’]s?$/, "");
      if (known.has(candidate)) {
        matched = j - i;
        break;
      }
    }
    const w = words[i];
    if (matched > 0 || ["of", "and", "for"].includes(w)) {
      if (current.length) runs.push(current.join(" "));
      current = [];
      i += Math.max(matched, 1);
    } else {
      current.push(w);
      i++;
    }
  }
  if (current.length) runs.push(current.join(" "));
  return runs.map((r) => r.replace(/['’]s?$/, "").replace(/\s+(of|and|for)$/, "")).filter(Boolean);
}

export const undefinedTerms: CheckDef = {
  id: "R-TERM-UNDEFINED",
  pack: "core",
  name: "Capitalized term used but never defined",
  description:
    "Finds capitalized phrases used the way defined terms are used (after 'the', 'any', 'each' or a possessive) that are not defined anywhere in the document and are not a known name, a section title or a statute.",
  categories: ["undefined-term", "typo"],
  run: ({ doc }) => {
    const known = knownNames(doc);
    const defined = Array.from(new Set(doc.definitions.map((d) => d.term)));
    const found = new Map<string, { paraIdx: number; quote: string }[]>();
    for (const p of doc.paragraphs) {
      if (p.isHeading || isMostlyCaps(p.text) || /^\(.*\)$/.test(p.text)) continue;
      const candidates: { phrase: string; index: number; full: string }[] = [];
      for (const m of p.text.matchAll(AFTER_DET_RE)) candidates.push({ phrase: m[1], index: m.index ?? 0, full: m[0] });
      for (const m of p.text.matchAll(POSSESSIVE_RE)) candidates.push({ phrase: m[1], index: m.index ?? 0, full: m[0] });
      for (const c of candidates) {
        const before = p.text.slice(Math.max(0, c.index - 1), c.index);
        if (/["“]/.test(before)) continue;
        const after = p.text.slice(c.index + c.full.length, c.index + c.full.length + 12);
        if (/^["”]/.test(after)) continue; // the phrase is itself being defined
        if (/^\s+of\s+\d{4}/.test(after)) continue; // full statute name, e.g. "... Act of 1940"
        // Formal names such as "Amended and Restated Limited Partnership Agreement" or
        // "Securities and Exchange Commission" are titles, not undefined terms.
        if (/\sand\s/.test(c.phrase) && c.phrase.split(/\s+/).length >= 4) continue;
        for (const run of uncoveredRuns(c.phrase, known)) {
          const first = run.split(" ")[0];
          if (STRUCTURAL_WORDS.has(first) || run.length < 3) continue;
          const list = found.get(run) ?? [];
          list.push({ paraIdx: p.idx, quote: run });
          found.set(run, list);
        }
      }
    }
    const issues: (Issue | null)[] = [];
    for (const [term, uses] of found) {
      // A near-miss of a defined term is a misspelling, not a new term.
      const near = defined.find((d) => d.length > 4 && levenshtein(d.toLowerCase(), term.toLowerCase()) <= 2);
      if (near) {
        const u = uses[0];
        issues.push(
          makeIssue(doc, {
            ruleId: "R-TERM-UNDEFINED",
            category: "typo",
            basis: "A",
            severity: "S2",
            resolution: "auto-fix",
            title: `"${term}" looks like a misspelling of the defined term "${near}"`,
            description: `"${term}" is not defined, but it differs from the defined term "${near}" by one or two letters.`,
            evidence: [u],
            suggestion: `Replace "${term}" with "${near}".`,
            fix: { paraIdx: u.paraIdx, find: term, replace: near },
          }),
        );
        continue;
      }
      issues.push(
        makeIssue(doc, {
          ruleId: "R-TERM-UNDEFINED",
          category: "undefined-term",
          basis: "A",
          severity: "S2",
          resolution: "reviewer",
          title: `"${term}" is used as a defined term but is never defined`,
          description: `"${term}" is capitalized like a defined term and appears ${uses.length} time(s), but the document has no definition for it. A form field that depends on it cannot be labelled reliably.`,
          evidence: uses.slice(0, 3),
          suggestion: `Add a definition of "${term}", or replace it with an existing defined term if one was intended.`,
          counselQuestion: `"${term}" is used but not defined. Should it be defined, or should an existing defined term be used instead?`,
          confidence: 0.75,
        }),
      );
    }
    return compact(issues);
  },
};

function isMostlyCaps(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  return letters.length > 0 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.8;
}

function countUses(doc: DocModel, def: DefinedTerm): number {
  const re = termRegex(def.term);
  let n = 0;
  for (const p of doc.paragraphs) {
    for (const m of p.text.matchAll(re)) {
      const i = m.index ?? 0;
      const quoted = /["“]$/.test(p.text.slice(Math.max(0, i - 1), i)) && /^["”]/.test(p.text.slice(i + m[0].length));
      if (!quoted) n++;
    }
  }
  return n;
}

export const unusedDefinitions: CheckDef = {
  id: "R-TERM-UNUSED",
  pack: "core",
  name: "Defined term never used",
  description:
    "Lists terms that are defined but never used outside their own definition. Usually harmless, but often a sign that a clause was deleted or renamed.",
  categories: ["unused-definition"],
  run: ({ doc }) => {
    const seen = new Set<string>();
    return compact(
      doc.definitions.map((d) => {
        if (seen.has(d.term)) return null;
        seen.add(d.term);
        if (countUses(doc, d) > 0) return null;
        return makeIssue(doc, {
          ruleId: "R-TERM-UNUSED",
          category: "unused-definition",
          basis: "A",
          severity: "S3",
          resolution: "reviewer",
          title: `"${d.term}" is defined but never used`,
          description: `The term "${d.term}" is defined in ${sectionLabel(doc, d.sectionId)} but does not appear anywhere else in the document.`,
          evidence: [{ paraIdx: d.paraIdx, quote: d.term }],
          suggestion: `Check whether a clause that used "${d.term}" was removed. If not needed, the definition can be deleted.`,
        });
      }),
    );
  },
};

export const duplicateDefinitions: CheckDef = {
  id: "R-TERM-DUPLICATE",
  pack: "core",
  name: "Term defined more than once",
  description:
    "Finds terms defined in more than one place. If the definitions differ, the meaning depends on which one applies, so it goes to counsel.",
  categories: ["duplicate-definition"],
  run: ({ doc }) => {
    const groups = new Map<string, DefinedTerm[]>();
    for (const d of doc.definitions) groups.set(d.term, [...(groups.get(d.term) ?? []), d]);
    const issues: (Issue | null)[] = [];
    for (const [term, defs] of groups) {
      const distinct = defs.filter((d, i) => defs.findIndex((x) => x.paraIdx === d.paraIdx) === i);
      if (distinct.length < 2) continue;
      const bodies = new Set(
        distinct.map((d) =>
          d.definition
            .replace(/["“”]/g, "")
            .replace(/^.*?\b(means|has the meaning)\b/, "")
            .trim()
            .toLowerCase(),
        ),
      );
      const differ = bodies.size > 1;
      issues.push(
        makeIssue(doc, {
          ruleId: "R-TERM-DUPLICATE",
          category: "duplicate-definition",
          basis: differ ? "B" : "A",
          severity: "S2",
          resolution: differ ? "counsel" : "reviewer",
          title: `"${term}" is defined ${distinct.length} times${differ ? " with different meanings" : ""}`,
          description: `"${term}" is defined in ${distinct.map((d) => sectionLabel(doc, d.sectionId)).join(" and ")}.${differ ? " The definitions are not the same, so a form field or validation rule based on it is ambiguous." : ""}`,
          evidence: distinct.map((d) => ({ paraIdx: d.paraIdx, quote: d.definition })),
          suggestion: differ
            ? "Ask counsel which definition governs, then keep one definition or rename the local one."
            : "Keep one definition and delete the other.",
          counselQuestion: differ
            ? `"${term}" has two different definitions (${distinct.map((d) => sectionLabel(doc, d.sectionId)).join(" and ")}). Which one governs, and should the other be renamed or removed?`
            : undefined,
        }),
      );
    }
    return compact(issues);
  },
};

export const termCase: CheckDef = {
  id: "R-TERM-CASE",
  pack: "core",
  name: "Defined term written in lower case",
  description:
    "Finds places where a multi-word defined term is written in lower case after 'the' (e.g. 'the partnership agreement'), which leaves it unclear whether the defined meaning applies.",
  categories: ["defined-term-case"],
  run: ({ doc }) => {
    const issues: (Issue | null)[] = [];
    const terms = Array.from(new Set(doc.definitions.map((d) => d.term))).filter((t) => t.includes(" "));
    for (const term of terms) {
      const lower = term.toLowerCase();
      const re = new RegExp(String.raw`\bthe\s+(${termVariants(lower).map(esc).join("|")})\b`, "g");
      const defParas = new Set(doc.definitions.filter((d) => d.term === term).map((d) => d.paraIdx));
      for (const p of doc.paragraphs) {
        if (defParas.has(p.idx)) continue;
        for (const m of p.text.matchAll(re)) {
          if (m[1] === lower || termVariants(lower).includes(m[1])) {
            issues.push(
              makeIssue(doc, {
                ruleId: "R-TERM-CASE",
                category: "defined-term-case",
                basis: "A",
                severity: "S3",
                resolution: "auto-fix",
                title: `Defined term "${term}" written in lower case`,
                description: `"${m[0]}" in ${sectionLabel(doc, p.sectionId)} probably refers to the defined term "${term}", but lower case leaves that unclear.`,
                evidence: [{ paraIdx: p.idx, quote: m[0] }],
                suggestion: `Capitalize as "the ${term}" if the defined meaning is intended.`,
                fix: { paraIdx: p.idx, find: m[1], replace: m[1] === lower ? term : term + m[1].slice(lower.length) },
                confidence: 0.7,
              }),
            );
          }
        }
      }
    }
    return compact(issues);
  },
};
