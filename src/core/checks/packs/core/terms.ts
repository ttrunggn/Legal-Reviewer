// Defined-term checks: undefined, unused, duplicate, wrong case.
import { SCOPED } from "./agreement";
import type { DefinedTerm, DocModel, Issue } from "../../../types";
import { getDictionary, INSTITUTION_END, OFFICE_WORDS, PARTY_SYNONYMS, PROPER_NOUN_ALLOWLIST, STRUCTURAL_WORDS } from "../../lexicon";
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
  // Titles of forms and pages that are not numbered sections: "INVESTOR PROFILE FORM", "Benefit Plan Matters Questionnaire".
  for (const p of doc.paragraphs) {
    const words = p.text.split(/\s+/);
    if (words.length > 10 || /[.,;:]$/.test(p.text) || !/^[A-Z]/.test(p.text)) continue;
    if (words.every((w) => /^(?:of|and|the|for|to|or|as|in|by|with)$/i.test(w) || /^[A-Z(]/.test(w))) known.add(titleCase(p.text));
  }
  for (const n of PROPER_NOUN_ALLOWLIST) known.add(n);
  return known;
}

const titleCase = (t: string) =>
  t
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(Of|And|The|For|To|Or|As|In|By|With)\b/g, (w) => w.toLowerCase());

// Where the text of a clause starts: after its number and its title, "(k) Full Contribution; Default. The Investor ...".
// The words of a title are capitalized because it is a title.
function bodyStart(text: string): number {
  const m = text.match(/^(?:(?:Section\s+)?\d+(?:\.\d+)*\.?|\([a-zA-Z0-9]{1,4}\))?\s*((?:[^.:]|\b[A-Z]\.){2,140}?)[.:](?=\s|$)/);
  if (!m) return 0;
  const words = m[1].split(/[\s/]+/).filter((w) => /[A-Za-z]/.test(w));
  const small = words.filter((w) => /^[a-z]/.test(w));
  const isTitle = words.length <= 18 && small.every((w) => /^(?:of|and|the|for|to|or|as|in|by|with|a|an|on|from|does|not)$/.test(w));
  return isTitle ? m[0].length : 0;
}

// A label on a form ("Your Total Number of Beneficial Owners:"), not a sentence.
const isFormLabel = (text: string) => text.split(/\s+/).length <= 12 && !/[.;,?]$/.test(text);

// "Capitalized terms not defined here have the meanings in the Partnership Agreement."
const CARVE_OUT_RE =
  /capitali[sz]ed\s+terms?\b[^.]{0,120}?\bnot\b[^.]{0,30}?\bdefined\b[^.]*?\b(?:meanings?|definitions?|as defined)\b[^.]*?\bin\s+(?:the|that certain|such)\s+((?:[^.(]|\([^)]*\)){3,200})/gi;

// The other document that supplies the meaning of undefined terms, with the sentence that says so.
export function termSource(doc: DocModel): { name: string; paraIdx: number; quote: string } | null {
  const terms = doc.definitions.map((d) => d.term);
  const own = doc.paragraphs.slice(0, 12).map((p) => p.text.toLowerCase());
  for (const p of doc.paragraphs) {
    for (const m of p.text.matchAll(CARVE_OUT_RE)) {
      const name = m[1].match(/(?:[A-Z][\w&'’-]*\s+(?:(?:of|and|for)\s+)?)*(?:Agreement|Memorandum|Indenture|Deed|Articles|Bylaws)\b/)?.[0];
      if (!name || own.some((t) => t === name.toLowerCase()) || /^(?:This|Such)\b/.test(name)) continue;
      // "the Fund's Second Amended Partnership Agreement" may be called "Partnership Agreement" here.
      const short = terms.filter((t) => name.endsWith(t)).sort((a, b) => b.length - a.length)[0];
      return { name: short ?? name.replace(/^.*['’]s\s+/, ""), paraIdx: p.idx, quote: m[0] };
    }
  }
  return null;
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

type Use = { paraIdx: number; quote: string };

// Capitalized phrases used the way defined terms are used, with no definition in the document.
function undefinedUses(doc: DocModel): Map<string, Use[]> {
  const known = knownNames(doc);
  const found = new Map<string, Use[]>();
  for (const p of doc.paragraphs) {
    if (p.isHeading || isMostlyCaps(p.text) || /^\(.*\)$/.test(p.text) || isFormLabel(p.text)) continue;
    const start = bodyStart(p.text);
    const candidates: { phrase: string; index: number; full: string }[] = [];
    for (const m of p.text.matchAll(AFTER_DET_RE)) candidates.push({ phrase: m[1], index: m.index ?? 0, full: m[0] });
    for (const m of p.text.matchAll(POSSESSIVE_RE)) {
      // "The Miller's Fund, L.P." is a name.
      if (/^,?\s*(?:L\.\s?P\.|LP|LLC|L\.L\.C\.|Ltd|Inc|LLP)/.test(p.text.slice((m.index ?? 0) + m[0].length))) continue;
      candidates.push({ phrase: m[1], index: m.index ?? 0, full: m[0] });
    }
    for (const c of candidates) {
      if (c.index < start) continue;
      if (/["“]/.test(p.text.slice(Math.max(0, c.index - 1), c.index))) continue;
      const rest = p.text.slice(c.index + c.full.length);
      const after = rest.slice(0, 12);
      if (/^["”]/.test(after)) continue; // the phrase is itself being defined
      if (/^\s+of\s+\d{4}/.test(after)) continue; // full statute name, e.g. "... Act of 1940"
      if (/^(?:\s+(?:(?:in|of|and|for|on)\s+)?(?:the\s+)?[A-Z][\w-]*){1,8}?\s+Act\b/.test(rest)) continue; // "the Electronic Signatures in Global ... Act"
      if (/^\s+(?:\d|(?:licen[sc]es?|forms?|rules?|exam)\b)/.test(after)) continue; // "Category 19", "a General Securities Representative license"
      if (/^\s*\(["“]?[A-Z0-9]/.test(after) || /^\s*\((?:the\s)?["“]/.test(after)) continue; // a name that gets its short form here
      if (/^\s+of\s+(?:the\s+)?[A-Z]/.test(after) && OFFICE_WORDS.test(c.phrase.split(" ").pop()!)) continue;
      // Formal names such as "Amended and Restated Limited Partnership Agreement" or
      // "Securities and Exchange Commission" are titles, not undefined terms.
      if (/\sand\s/.test(c.phrase) && c.phrase.split(/\s+/).length >= 4) continue;
      if (INSTITUTION_END.test(c.phrase) || (/\sof\s/.test(c.phrase) && OFFICE_WORDS.test(c.phrase.split(" ")[0]))) continue;
      const runs = uncoveredRuns(c.phrase, known);
      // "the Accredited Investor Representation": part of it is a known term, so the rest is a longer name, not a term.
      const whole = runs.length === 1 && runs[0] === c.phrase.replace(/['’]s?$/, "");
      const split = /\s(?:of|and|for)\s/.test(c.phrase);
      if (!whole && !split) continue;
      for (const run of runs) {
        const first = run.split(" ")[0];
        const n = run.split(" ").length;
        if (STRUCTURAL_WORDS.has(first) || OFFICE_WORDS.test(first) || run.length < 3) continue;
        if (n >= 5 || DETERMINER_WORDS.includes(run.toLowerCase()) || OFFICE_WORDS.test(run.split(" ").pop()!)) continue;
        if (n === 1 && [...PROPER_NOUN_ALLOWLIST].some((name) => name.startsWith(`${run} `))) continue; // "the Cayman islands"
        found.set(run, [...(found.get(run) ?? []), { paraIdx: p.idx, quote: run }]);
      }
    }
  }
  // "Commitment" and "Commitments" are one term.
  for (const [term, uses] of [...found]) {
    const single = term.replace(/ies$/, "y").replace(/s$/, "");
    if (single !== term && (found.has(single) || known.has(single))) {
      if (found.has(single)) found.set(single, [...found.get(single)!, ...uses]);
      found.delete(term);
    }
  }
  return found;
}

const usesThis = (doc: DocModel, name: string) =>
  doc.paragraphs.reduce((n, p) => n + p.text.split(new RegExp(String.raw`\b[Tt]his ${esc(name)}\b`)).length - 1, 0);

export const undefinedTerms: CheckDef = {
  id: "R-TERM-UNDEFINED",
  pack: "core",
  name: "Capitalized term used but never defined",
  description:
    "Finds capitalized phrases used the way defined terms are used (after 'the', 'any', 'each' or a possessive) that are not defined anywhere in the document and are not a known name, a title or a statute. If the document says such terms take their meaning from another agreement, they are listed once, as one question about that agreement.",
  categories: ["undefined-term", "typo"],
  run: ({ doc }) => {
    const defined = Array.from(new Set(doc.definitions.map((d) => d.term)));
    const found = undefinedUses(doc);
    const source = termSource(doc);
    const elsewhere: [string, Use[]][] = [];
    const issues: (Issue | null)[] = [];
    for (const [term, uses] of found) {
      // A near-miss of a defined term is a misspelling, not a new term. An ordinary English word is not a near-miss.
      const ordinary = !term.includes(" ") && getDictionary().has(term.toLowerCase());
      const near = ordinary ? undefined : defined.find((d) => d.length > 4 && levenshtein(d.toLowerCase(), term.toLowerCase()) <= 2);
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
      // "the Fund" in a document that calls it "the Partnership": likely left over from another document.
      // "this Agreement" in one that calls itself "this Subscription Agreement" everywhere else.
      const ownName = term === "Agreement" ? defined.find((d) => d.endsWith(" Agreement") && usesThis(doc, d) > uses.length) : undefined;
      const twin = ownName ?? PARTY_SYNONYMS.find((g) => g.includes(term))?.find((g) => g !== term && defined.includes(g));
      if (source && !twin) {
        elsewhere.push([term, uses]);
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
          description: `"${term}" is capitalized like a defined term and appears ${uses.length === 1 ? "once" : `${uses.length} times`}, but the document has no definition for it.${twin ? ` The document defines "${twin}", which may be what is meant.` : ""} A form field that depends on it cannot be labelled reliably.`,
          evidence: uses.slice(0, 3),
          suggestion: twin
            ? `Replace "${term}" with "${twin}" if they are the same, or add a definition.`
            : `Add a definition of "${term}", or replace it with an existing defined term if one was intended.`,
          counselQuestion: twin
            ? `"${term}" is used but not defined. Is it the same as "${twin}"?`
            : `"${term}" is used but not defined. Should it be defined, or should an existing defined term be used instead?`,
          confidence: 0.75,
        }),
      );
    }
    if (source && elsewhere.length > 0) {
      const names = elsewhere.map(([t]) => t).sort();
      const once = elsewhere.filter(([, u]) => u.length === 1).map(([t]) => t);
      issues.push(
        makeIssue(doc, {
          ruleId: "R-TERM-UNDEFINED",
          category: "undefined-term",
          basis: "A",
          severity: "S2",
          resolution: "reviewer",
          title: `${names.length} capitalized ${names.length === 1 ? "term takes its" : "terms take their"} meaning from the ${source.name}`,
          description: `The document says that terms it does not define have the meaning given in the ${source.name}. Used here without a definition: ${names.join(", ")}.${once.length && once.length < names.length ? ` Used only once, so check these first: ${once.join(", ")}.` : ""} The form cannot be labelled without that agreement.`,
          evidence: [{ paraIdx: source.paraIdx, quote: source.quote }, ...elsewhere.slice(0, 2).map(([, u]) => u[0])],
          suggestion: `Have the ${source.name} at hand and check that it defines each of these terms.`,
          counselQuestion: `Please send the current ${source.name}. Does it define each of these terms: ${names.join(", ")}?`,
          confidence: 0.8,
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

// The words a parenthetical definition stands for: "... The Miller's Fund, L.P." before '(the "Partnership")'.
function antecedent(doc: DocModel, d: DefinedTerm): string {
  const text = doc.paragraphs[d.paraIdx].text; // the sentence would be cut at "L.P."
  const at = text.search(new RegExp(String.raw`["“]${esc(d.term)}[.,]?["”]`));
  const before = text.slice(0, Math.max(at, 0));
  return before.slice(0, before.lastIndexOf("(")).trim();
}
const NAME_NOISE = new Set(["the", "a", "an", "of", "as", "amended", "in", "to", "and", "for", "us", "or", "with"]);
const nameWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/[.,'’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !NAME_NOISE.has(w));
// Same thing if the last words agree: at least two of the last three words before the parenthesis.
function sameName(a: string, b: string): boolean {
  const [x, y] = [nameWords(a).slice(-3), nameWords(b).slice(-5)];
  return x.length > 0 && x.filter((w) => y.includes(w)).length >= Math.min(2, x.length);
}

export const duplicateDefinitions: CheckDef = {
  id: "R-TERM-DUPLICATE",
  pack: "core",
  name: "Term defined more than once",
  description:
    "Finds terms defined in more than one place. If the definitions differ, the meaning depends on which one applies, so it goes to counsel.",
  categories: ["duplicate-definition"],
  run: ({ doc }) => {
    const groups = new Map<string, DefinedTerm[]>();
    for (const d of doc.definitions) if (!SCOPED.test(d.definition)) groups.set(d.term, [...(groups.get(d.term) ?? []), d]);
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
      // '(the "Securities Act")' after "U.S. Securities Act of 1933" and again after "Securities Act of 1933": the same thing twice.
      const named = distinct.map((d) => (d.style === "parenthetical" ? antecedent(doc, d) : null));
      const sameThing = named.every((n) => n) && named.every((n) => sameName(n!, named[0]!));
      const differ = bodies.size > 1 && !sameThing;
      issues.push(
        makeIssue(doc, {
          ruleId: "R-TERM-DUPLICATE",
          category: "duplicate-definition",
          basis: differ ? "B" : "A",
          severity: sameThing ? "S3" : "S2",
          resolution: differ ? "counsel" : "reviewer",
          title: `"${term}" is defined ${distinct.length} times${differ ? " with different meanings" : ""}`,
          description: `"${term}" is defined in ${distinct.map((d) => sectionLabel(doc, d.sectionId)).join(" and ")}.${differ ? " The definitions are not the same, so a form field based on it is ambiguous." : ""}`,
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
        if (new RegExp(String.raw`\b(?:an?|any)\s+${esc(lower)}\b`, "i").test(p.text)) continue; // "an employee benefit plan ... the employee benefit plan": any such plan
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
