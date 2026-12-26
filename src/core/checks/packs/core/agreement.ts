// Places that should agree and do not: one term with two sources, a document with two names, a range or a
// reference that misses its target, one record kept for two periods.
// These rules compare wording. They do not read for meaning, so the items they serve stay "not checked"
// until a person or the AI layer has read the text.
import { sentences } from "../../../parse/facts";
import type { DocModel, Issue, IssueCategory, Paragraph, Section, Severity } from "../../../types";
import { compact, makeIssue, sectionLabel, sectionRange, type CheckDef } from "../../util";

type Quote = { paraIdx: number; quote: string };
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SMALL = new Set(
  "a an and any all are as at be been by each every for from has have in into is it its no nor not of on or our own shall such that the their them then there these they this those to under upon was were which will with would may must can hereof herein hereto hereunder thereof same other".split(
    " ",
  ),
);
// The words that carry meaning, in singular form, so "such identities" and "identity" can meet.
export const contentWords = (s: string): Set<string> =>
  new Set(
    (s.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? [])
      .filter((w) => !SMALL.has(w))
      .map((w) => w.replace(/ies$/, "y").replace(/(?<=[^s])s$/, "")),
  );
const likeness = (a: Set<string>, b: Set<string>) => {
  if (a.size === 0 || b.size === 0) return 0;
  return [...a].filter((w) => b.has(w)).length / Math.max(a.size, b.size);
};

function finding(
  doc: DocModel,
  ruleId: string,
  i: { title: string; description: string; question: string; suggestion: string; evidence: Quote[] } & {
    severity?: Severity;
    category?: IssueCategory;
    confidence?: number;
  },
): Issue | null {
  return makeIssue(doc, {
    ruleId,
    category: i.category ?? "inconsistency",
    basis: "B",
    severity: i.severity ?? "S2",
    resolution: "counsel",
    title: i.title,
    description: i.description,
    evidence: i.evidence,
    suggestion: i.suggestion,
    counselQuestion: i.question,
    confidence: i.confidence ?? 0.75,
  });
}

// ---------- one term, two sources ----------

const AGREEMENT = /\b(?:agreement|constitution|prospectus|side letter|memorandum|articles|charter|deed|by-?laws|LPA|PPM)\b/i;
const SOURCE = String.raw`((?:the|its|such)?\s*(?:[A-Z][\w&’'.-]*|of|and|the|Section|Rule|\d[\w().-]*)(?:\s+(?:[A-Z][\w&’'.-]*|of|and|the|\d[\w().-]*)){0,8})`;
// "X (as defined in the Partnership Agreement)" and "“X” bears the meaning ascribed to it in the Partnership Agreement"
const DEFINED_ELSEWHERE = new RegExp(
  String.raw`(?:["“]([A-Z][^"”]{1,60})["”]|((?:[A-Z][\w-]*)(?:\s+[A-Z][\w-]*){0,4}))\s*(?:,\s*)?\(?\s*(?:as\s+(?:such\s+term\s+is\s+|that\s+term\s+is\s+)?defined\s+(?:in|under|by)|within\s+the\s+meaning\s+of|(?:shall\s+|will\s+)?(?:have|has|bears?|carry|carries)\s+the\s+(?:same\s+)?meanings?\s+(?:\w+\s+){0,6}?(?:in|under|by))\s+${SOURCE}`,
  "g",
);
// “X” as the subject of its sentence: "The “Investment Period” begins on ...", "“X” means ...".
const DEFINED_HERE =
  /(?:^|[.;:]\s+|\band\s+)(?:[Tt]he\s+|[Aa]n?\s+)?["“]([A-Z][^"”]{1,60})["”]\s*(?!(?:or|and|as|in|of|to|for|within)\b)(?:shall\s+)?[a-z]+\b|["“]([A-Z][^"”]{1,60})["”]\s*(?:shall\s+)?(?:means?|includes?|refers?\s+to|is\s+defined\s+as)\b/g;
const TAKES_MEANING = /["”]\s*(?:shall\s+|will\s+)?(?:have|has|bears?|carry|carries)$/i; // the source comes next: read by DEFINED_ELSEWHERE
// "Solely for purposes of this Section 8.1, “Affiliate” has ...": a second meaning that says where it applies.
export const SCOPED =
  /\bfor (?:the )?purposes? of (?:this|these|the preceding|the foregoing) (?:[Ss]ection|[Cc]lause|[Pp]aragraph|[Aa]rticle|[Aa]nnex|[Ee]xhibit|[Ss]chedule|[Aa]ppendix|[Qq]uestion\w*|[Pp]art|[Ii]tem|[Rr]epresentation)|\bin (?:place|lieu) of the (?:meaning|definition)|\bas used in this (?:[Ss]ection|[Cc]lause|[Pp]aragraph|[Aa]nnex|[Ee]xhibit|[Ss]chedule)\b/;
const THIS_DOCUMENT = /^(?:this|these)\b|^(?:Section|Article|Annex|Exhibit|Schedule|Appendix)\s+[\w.()]+$|\bhereof\b/i;

export const termSources: CheckDef = {
  id: "R-TERM-SOURCE",
  pack: "core",
  name: "One term defined in two different places",
  description:
    "A term that this document defines, and that another line says is defined in a different agreement. The two definitions can differ, so an investor could answer yes under one and no under the other.",
  categories: ["duplicate-definition"],
  run: ({ doc }) => {
    interface Def extends Quote {
      source: string; // "" = this document
      text: string;
    }
    const byTerm = new Map<string, Def[]>();
    const add = (term: string, d: Def) => {
      const k = term.replace(/^(?:The|An?|Each|Any|Such)\s+/, "").replace(/s$/, "");
      byTerm.set(k, [...(byTerm.get(k) ?? []), d]);
    };
    for (const p of doc.paragraphs) {
      for (const m of p.text.matchAll(DEFINED_HERE)) {
        const near = sentences(p.text).find((x) => x.includes(m[1] ?? m[2])) ?? p.text;
        if (TAKES_MEANING.test(m[0]) || SCOPED.test(near)) continue;
        const quote = m[0].replace(/^(?:[.;:]\s+|and\s+)/, "");
        add(m[1] ?? m[2], { source: "", text: p.text.slice(m.index), paraIdx: p.idx, quote });
      }
      for (const m of p.text.matchAll(DEFINED_ELSEWHERE)) {
        const source = m[3].trim();
        if (THIS_DOCUMENT.test(source) || SCOPED.test(sentences(p.text).find((x) => x.includes(m[0])) ?? "")) continue;
        add(m[1] ?? m[2], { source, text: "", paraIdx: p.idx, quote: m[0] });
      }
    }
    for (const d of doc.definitions)
      if (d.style === "parenthetical") add(d.term, { source: "", text: d.definition, paraIdx: d.paraIdx, quote: `“${d.term}”` });
    const out: (Issue | null)[] = [];
    for (const [term, defs] of byTerm) {
      const outside = defs.find((d) => d.source && AGREEMENT.test(d.source));
      if (!outside) continue;
      const name = (s: string) => [...contentWords(s)].sort().join(" ");
      const other = defs.find(
        (d) =>
          d !== outside &&
          (d.source
            ? name(d.source) !== name(outside.source)
            : !new RegExp(escape(outside.source.replace(/^(?:the|its|such)\s+/i, "")), "i").test(d.text.slice(0, 400))),
      );
      if (!other) continue;
      const where = other.source ? other.source : "this document";
      out.push(
        finding(doc, "R-TERM-SOURCE", {
          category: "duplicate-definition",
          title: `"${term}" is defined in two places: ${where} and ${outside.source}`,
          description: `${sectionLabel(doc, doc.paragraphs[other.paraIdx].sectionId)} takes "${term}" from ${where}, and ${sectionLabel(doc, doc.paragraphs[outside.paraIdx].sectionId)} says it is defined in ${outside.source}. If the two definitions differ, the same investor could fall under one and not the other.`,
          evidence: [other, outside],
          suggestion: "Ask counsel which definition applies and use it in both places.",
          question: `"${term}" is defined in ${where} and also said to be defined in ${outside.source}. Which definition applies?`,
        }),
      );
    }
    return compact(out);
  },
};

// ---------- the document's own name ----------

const OWN_NAME =
  /\b[Tt]his\s+((?:[A-Z][\w-]*\s+){0,4}(?:Agreement|Booklet|Package|Packet|Application|Documents?|Deed|Letter|Instrument|Memorandum|Contract|Form))\b/g;

export const ownName: CheckDef = {
  id: "R-NAME",
  pack: "core",
  name: "The document calls itself by a second name",
  description:
    "Collects what the document calls itself (“this Subscription Agreement”) and flags another name that is used the same way and is never defined. A reader can think that a separate document exists.",
  categories: ["inconsistency"],
  run: ({ doc }) => {
    const uses = new Map<string, Quote[]>();
    for (const p of doc.paragraphs)
      for (const m of p.text.matchAll(OWN_NAME)) uses.set(m[1], [...(uses.get(m[1]) ?? []), { paraIdx: p.idx, quote: m[0] }]);
    if (uses.size < 2) return [];
    const words = (s: string) => s.toLowerCase().split(/\s+/);
    const within = (a: string, b: string) => words(a).every((w) => words(b).includes(w));
    const [main] = [...uses].sort((a, b) => b[1].length - a[1].length || a[1][0].paraIdx - b[1][0].paraIdx)[0];
    const headings = [
      ...doc.sections.map((s) => s.title),
      ...doc.paragraphs.filter((p) => p.text.length <= 100 && !/[.;,:]$/.test(p.text)).map((p) => p.text),
      doc.paragraphs[0]?.text ?? "",
    ];
    const all = doc.paragraphs.map((p) => p.text).join("\n");
    return compact(
      [...uses].map(([name, where]) => {
        if (name === main || within(name, main) || within(main, name)) return null;
        // The name of an annex, of the title page, or one that is explained somewhere.
        if (headings.some((h) => within(name, h.replace(/[^\w\s-]/g, "")))) return null;
        if (new RegExp(`["“]${escape(name)}["”]`).test(all)) return null;
        // A named document that is spoken of in other ways too: "the Side Letter ... this Side Letter".
        if (new RegExp(`\\b(?:[Tt]he|[Aa]ny|[Aa]|[Ee]ach|[Ss]uch)\\s+${escape(name)}\\b`).test(all)) return null;
        return finding(doc, "R-NAME", {
          title: `The document calls itself "this ${name}" as well as "this ${main}"`,
          description: `"this ${name}" appears ${where.length === 1 ? "once" : `${where.length} times`} and is not defined. Everywhere else the document is "this ${main}". A reader can think that a separate ${name} exists.`,
          evidence: where.slice(0, 3),
          suggestion: `Ask whether "this ${main}" is meant, or whether a document is missing.`,
          question: `"this ${name}" is not defined. Is it this ${main}, or a separate document?`,
        });
      }),
    );
  },
};

// ---------- ranges and annexes that miss their target ----------

const RANGE =
  /\b(?:(?:sub-?)?(?:paragraphs?|clauses?|sections?)|items?|representations?(?: and warranties)?|statements?|parts?)\s+\(([a-z]{1,2}|[A-Z]{1,2}|[ivx]{1,5}|\d{1,2})\)\s*(?:through|thru|to|–|—|-)\s*\(?([a-z]{1,2}|[A-Z]{1,2}|[ivx]{1,5}|\d{1,2})\)(?:\s*,?\s*(?:inclusive,?\s*)?(?:(?:of|in)\s+(this(?:\s+(?:Section|Article|Agreement|clause|paragraph))?(?:\s+[\d.]*\d)?|Section\s+[\d.]+|Article\s+[\dIVX]+)|(above|below|hereof))?)?/g;
const NUMBER_RANGE = /\b[Ss]ections?\s+(\d{1,2}(?:\.\d{1,2})+)\s*(?:through|thru|to|–|—|-)\s*(\d{1,2}(?:\.\d{1,2})+)/g;
const STATEMENTS =
  /\b(?:representations?|warrant(?:y|ies)|acknowledge?ments?|agreements?|statements?|information|covenants?|undertakings?|confirmations?|set forth|made in|contained in|foregoing)\b/i;

interface Item {
  label: string;
  p: Paragraph;
}
const STARTS_NUMBER = /^(?:(?:Section|Clause|Article)\s+)?(\d{1,2}(?:\.\d{1,2})*)[.)]?\s+\S/i;
// The lettered clauses that stand on their own lines in the same section, in order, and the line above them.
function lettered(doc: DocModel, near: number, like: string): { items: Item[]; lead: string } {
  const s = [...doc.sections]
    .reverse()
    .find((x) => x.paraIdx <= near && ["section", "article"].includes(x.kind) && sectionRange(doc, x.id)[1] > near);
  let [start, end] = s ? sectionRange(doc, s.id) : [0, doc.paragraphs.length];
  // Without section numbers the parser knows ("5. REPRESENTATIONS"), a paragraph that starts with a number ends the list.
  if (!s) {
    const edge = (i: number) => STARTS_NUMBER.test(doc.paragraphs[i].text) || doc.paragraphs[i].isHeading;
    for (let i = near; i >= 0; i--)
      if (edge(i)) {
        start = i;
        break;
      }
    for (let i = near + 1; i < end; i++) if (edge(i)) end = i;
  }
  const style = /^\d/.test(like) ? /^\((\d{1,2})\)\s*/ : /^[A-Z]/.test(like) ? /^\(([A-Z]{1,2})\)\s*/ : /^\(([a-z]{1,5})\)\s*/;
  const items = doc.paragraphs.slice(start, end).flatMap((p) => {
    const m = p.text.match(style);
    return m ? [{ label: m[1], p }] : [];
  });
  const first = items[0]?.p.idx ?? start;
  return { items, lead: first > start || first > 0 ? (doc.paragraphs[first - 1]?.text ?? "") : "" };
}
// The paragraph that carries a number: "clause 5" -> "5. REPRESENTATIONS. The Applicant ...".
function numbered(doc: DocModel, n: string): number | null {
  const s = doc.sections.find((x) => x.kind === "section" && x.number === n);
  return s?.paraIdx ?? doc.paragraphs.find((p) => p.text.match(STARTS_NUMBER)?.[1] === n)?.idx ?? null;
}
// "(y)", "(z)", "(aa)": the place of a label among letters. Roman numbers keep the order of the list.
const place = (l: string) => (/^\d/.test(l) ? Number(l) : (l.length - 1) * 26 + l.toLowerCase().charCodeAt(0) - 96);
const opening = (t: string) =>
  t
    .replace(/^\(\w+\)\s*|^\d[\d.]*\s*/, "")
    .toLowerCase()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");

export const ranges: CheckDef = {
  id: "R-RANGE",
  pack: "core",
  name: "A range of clauses stops too early or includes itself",
  description:
    "“the statements in paragraphs (a) through (y)”: checks the range against the list it names. Flags a range that includes the clause it stands in while the list goes on after it, or one that leaves out later clauses that begin like the ones it covers.",
  categories: ["broken-reference"],
  run: ({ doc }) => {
    const out: (Issue | null)[] = [];
    const report = (p: Paragraph, quote: string, own: boolean, left: string[], last: string) => {
      const rest = left.length === 1 ? `(${left[0]})` : `(${left[0]}) to (${left.at(-1)})`;
      out.push(
        finding(doc, "R-RANGE", {
          category: "broken-reference",
          title: `The range "${quote}" ${own ? "includes its own clause and " : ""}leaves out ${rest}`,
          description: `${sectionLabel(doc, p.sectionId)} speaks of "${quote}", but the list goes on to (${last}).${own ? " The range also includes the clause that contains it, which suggests that clauses were added after it was written." : ""} What is said about the range would not apply to the later clauses.`,
          evidence: [{ paraIdx: p.idx, quote }],
          suggestion: "Ask counsel where the range should end.",
          question: `Should "${quote}" also cover ${rest}?`,
        }),
      );
    };
    for (const p of doc.paragraphs) {
      for (const m of p.text.matchAll(RANGE)) {
        const [, from, to, of] = m;
        const sentence = sentences(p.text).find((x) => x.includes(m[0])) ?? p.text;
        const ownNumber = p.text.match(STARTS_NUMBER)?.[1];
        // "clause 5, namely paragraphs (a) to (d)": the list can be named before the range too.
        const named =
          (of && !of.startsWith("this") ? of.replace(/^\D+|\.$/g, "") : null) ??
          (of
            ? null
            : sentence.slice(0, sentence.indexOf(m[0])).match(/\b(?:[Ss]ection|[Cc]lause|[Aa]rticle)\s+(\d[\d.]*\d|\d)[^.;]{0,40}$/)?.[1]);
        if (named && named !== ownNumber && !p.sectionId?.startsWith(named)) {
          const at = numbered(doc, named);
          if (at === null) continue;
          check(lettered(doc, at, to), false);
        } else check(lettered(doc, p.idx, to), true);
        function check({ items: all, lead }: { items: Item[]; lead: string }, here: boolean) {
          // A nested (i), (ii) can stand between (a) and (b): keep the run that holds both ends.
          const i = all.findIndex((x) => x.label === from);
          const j = all.findIndex((x, k) => k > i && x.label === to);
          if (i === -1 || j === -1) return;
          const inside = all.slice(i, j + 1);
          const later = all.slice(j + 1).filter((x) => /^[ivx]+$/.test(to) || place(x.label) > place(to));
          if (later.length === 0) return;
          const own = here && inside.some((x) => x.p.idx === p.idx);
          const after = later.filter((x) => x.p.idx !== p.idx);
          const starts = new Set(inside.map((x) => opening(x.p.text)));
          // "The Applicant represents that: (a) it has ...; (b) no part of ...": one sentence, so one kind of clause.
          const oneList =
            /:\s*$/.test(lead) && /\b(?:all|each|every|any)\b/i.test(sentence) && !/\b(?:only|other than|except)\b/i.test(sentence);
          const alike = oneList ? after : after.filter((x) => starts.has(opening(x.p.text)));
          if (own ? after.length > 0 : STATEMENTS.test(sentence) && alike.length >= Math.max(1, after.length / 2))
            report(
              p,
              m[0].trim(),
              own,
              (own ? after : alike).map((x) => x.label),
              later.at(-1)!.label,
            );
        }
      }
      for (const m of p.text.matchAll(NUMBER_RANGE)) {
        const parent = m[2].split(".").slice(0, -1).join(".");
        if (m[1].split(".").slice(0, -1).join(".") !== parent) continue;
        const n = (s: Section) => Number(s.number.split(".").pop());
        const all = doc.sections.filter((s) => s.kind === "section" && s.number.split(".").slice(0, -1).join(".") === parent);
        const [from, to] = [Number(m[1].split(".").pop()), Number(m[2].split(".").pop())];
        const inside = all.filter((s) => n(s) >= from && n(s) <= to);
        const own = inside.some((s) => s.id === p.sectionId || p.sectionId?.startsWith(`${s.id}.`));
        const after = all.filter((s) => n(s) > to && s.id !== p.sectionId);
        if (inside.length < 2 || after.length === 0) continue;
        const body = (s: Section) => doc.paragraphs[s.paraIdx].text.replace(/^[\d.]+\s*(?:[A-Z][\w ,’'-]{0,60}\.\s+)?/, "");
        const starts = new Set(inside.map((s) => opening(body(s))));
        const alike = after.filter((s) => starts.has(opening(body(s))));
        const sentence = sentences(p.text).find((s) => s.includes(m[0])) ?? p.text;
        if (own || (STATEMENTS.test(sentence) && alike.length >= Math.max(1, after.length / 2)))
          report(
            p,
            m[0],
            own,
            (own ? after : alike).map((s) => s.number),
            after.at(-1)!.number,
          );
      }
    }
    return compact(out);
  },
};

// What an annex can be about, by the words of its title and of the sentence that points to it.
const TOPICS: [string, RegExp][] = [
  [
    "payment details",
    /\b(?:wire|wiring|bank(?:ing)?|account (?:details|specified|set|designated|identified|described|stated|listed)|payment instructions|remit\w*)\b/i,
  ],
  ["identity checks", /\b(?:anti-money|aml|kyc|know[- ]your|identity|identification|due diligence documents?|verification)\b/i],
  ["tax forms", /\b(?:w-?8\w*|w-?9|tax (?:forms?|certif\w+|status|information|documentation)|withholding|fatca|crs|self-certification)\b/i],
  ["investor questionnaire", /\b(?:questionnaire|eligibility|accredited|qualified (?:purchaser|client)|suitability)\b/i],
  ["privacy", /\bprivacy\b/i],
  ["signature page", /\bsignature pages?\b/i],
  ["benefit plans", /\b(?:erisa|benefit plan)\b/i],
  ["disqualification", /\b(?:bad actor|506\(d\)|disqualif\w+)\b/i],
  ["risks", /\b(?:risk factors?|risks|conflicts of interest)\b/i],
  ["transfers", /\b(?:transfer (?:form|notice|instrument|request)|form of transfer|assignment form)\b/i],
  ["fees", /\b(?:fee schedule|schedule of fees|fees and expenses|fee table)\b/i],
  ["definitions", /\b(?:definitions|defined terms|glossary)\b/i],
  ["beneficial owners", /\b(?:beneficial owners?|controlling persons?|control persons?)\b/i],
  ["capital calls", /\b(?:drawdown|capital call|funding) (?:schedule|notice|request|form)\b/i],
  ["power of attorney", /\bpower of attorney\b/i],
  ["notices", /\b(?:notice details|addresses for notices?|contact (?:details|information))\b/i],
];
const topicsIn = (s: string) => TOPICS.filter(([, re]) => re.test(s)).map(([t]) => t);

export const wrongAnnex: CheckDef = {
  id: "R-TARGET",
  pack: "core",
  name: "A reference points to the wrong annex",
  description:
    "Compares what a sentence says it will find in an annex, exhibit or schedule (“the account specified in Annex B”) with the title of that annex. Flags it when the title is about something else and another annex carries the right title.",
  categories: ["broken-reference"],
  run: ({ doc }) => {
    const annexes = doc.sections.filter((s) => ["annex", "exhibit", "schedule", "appendix"].includes(s.kind) && s.title);
    if (annexes.length < 2) return [];
    const seen = new Set<string>();
    return compact(
      doc.crossRefs.map((r) => {
        const target = annexes.find((s) => s.kind === r.kind && s.number === r.target);
        const p = doc.paragraphs[r.paraIdx];
        if (!target || p.idx === target.paraIdx) return null;
        const at = p.text.indexOf(r.raw);
        const clause = p.text
          .slice(0, at)
          .split(/[.;:]\s|,\s(?=(?:and|or|but)\s)/)
          .at(-1)!;
        const before = clause.split(/\s+/).slice(-14).join(" ");
        const after = p.text.slice(at + r.raw.length).match(/^\s*\([^)]{3,60}\)/)?.[0] ?? "";
        const said = topicsIn(`${before} ${after}`);
        const has = topicsIn(target.title);
        if (said.length === 0 || has.length === 0 || said.some((t) => has.includes(t))) return null;
        const right = annexes.filter((s) => s !== target && topicsIn(s.title).some((t) => said.includes(t)));
        if (right.length !== 1 || p.text.includes(right[0].label)) return null;
        const key = `${p.sectionId}|${target.id}`;
        if (seen.has(key)) return null;
        seen.add(key);
        const quote = `${before.split(/\s+/).slice(-4).join(" ")}${r.raw}`.trim();
        return finding(doc, "R-TARGET", {
          category: "broken-reference",
          title: `${r.raw} is "${target.title}", and the sentence is about ${said[0]}`,
          description: `${sectionLabel(doc, p.sectionId)} sends the investor to ${r.raw} for ${said.join(" and ")}. ${target.label} is "${target.title}". ${right[0].label}, "${right[0].title}", looks like the intended one.`,
          evidence: [
            { paraIdx: p.idx, quote: p.text.includes(quote) ? quote : r.raw },
            { paraIdx: target.paraIdx, quote: doc.paragraphs[target.paraIdx].text.slice(0, 80) },
          ],
          suggestion: `Ask whether ${right[0].label} is meant.`,
          question: `${sectionLabel(doc, p.sectionId)} refers to ${r.raw} ("${target.title}"). Should it be ${right[0].label} ("${right[0].title}")?`,
        });
      }),
    );
  },
};

// ---------- one record, two periods ----------

const UNITS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, eighteen: 18, twenty: 20, "twenty-four": 24, thirty: 30, "thirty-six": 36, forty: 40, "forty-eight": 48, sixty: 60, "seventy-two": 72, "eighty-four": 84, ninety: 90, "ninety-six": 96, "one hundred twenty": 120,
}; // prettier-ignore
const KEEP = /\b(?:retain|maintain|keep|kept|preserve|store|hold)(?:s|d|ed|ing)?\b/i;
const KEPT_THING =
  /\b(?:records?|evidence|documents?|documentation|cop(?:y|ies)|files?|information|books|data|correspondence|materials?)\b/i;
const PERIOD = new RegExp(
  String.raw`\b(?:(${Object.keys(UNITS)
    .sort((a, b) => b.length - a.length)
    .join("|")})(?:\s*\((\d{1,2})\))?|(\d{1,2}))[\s-]+(years?|months?)(?:['’]s?)?\b`,
  "i",
);

interface Kept extends Quote {
  months: number;
  period: string;
  what: Set<string>;
  start: Set<string>;
}
function keptRecords(doc: DocModel): Kept[] {
  return doc.paragraphs.flatMap((p) =>
    sentences(p.text)
      .flatMap((s) => s.split(/(?<=;)\s+|(?<=,)\s+(?=\([a-zA-Z]{1,3}\)\s)|(?<=,)\s+and\s+(?=shall\b)/))
      .flatMap((s) => {
        const m = s.match(PERIOD);
        const keep = m && [...s.slice(0, m.index).matchAll(new RegExp(KEEP, "gi"))].at(-1);
        if (!m || !keep) return [];
        const passive = /\b(?:be|is|are|been)\s+$/i.test(s.slice(0, keep.index));
        const before = passive
          ? s
              .slice(0, keep.index)
              .split(/[,;:]/)
              .at(-1)!
              .replace(/\b(?:shall|must|will|should|may|is|are)\s+be\s*$/i, "")
          : s.slice(keep.index + keep[0].length, m.index);
        const object = before.replace(/\b(?:for|during|until|not|no|less|fewer|least|minimum|period|a|than|at)\b/gi, " ");
        if (!KEPT_THING.test(object)) return [];
        const n = UNITS[(m[1] ?? "").toLowerCase()] ?? Number(m[2] ?? m[3]);
        const tail = s.slice(m.index! + m[0].length);
        const start =
          tail.match(
            /^[^.;]{0,20}?\b(?:from|after|following|of|since)\b((?:(?!\s+and\s+(?:shall|will|must|may|to)\b)[^.;,]){0,120})/i,
          )?.[1] ?? "";
        const quote = s.slice(
          Math.max(0, s.slice(0, m.index).lastIndexOf(" ", m.index! - 2)),
          m.index! + m[0].length + Math.min(90, tail.search(/[.;,]|\s+and\s+(?:shall|will|must|may|to)\b|$/)),
        );
        return [
          {
            paraIdx: p.idx,
            quote: quote.trim(),
            months: n * (/year/i.test(m[4]) ? 12 : 1),
            period: m[0],
            what: contentWords(object),
            start: contentWords(start),
          },
        ];
      }),
  );
}

export const keptPeriods: CheckDef = {
  id: "R-PERIOD",
  pack: "core",
  name: "The same record is kept for two different periods",
  description:
    "Reads how long records, evidence or copies have to be kept, and from when. Flags two different periods for the same kind of record with the same starting point.",
  categories: ["inconsistency"],
  run: ({ doc }) => {
    const kept = keptRecords(doc);
    for (let i = 0; i < kept.length; i++)
      for (let j = i + 1; j < kept.length; j++) {
        const [a, b] = [kept[i], kept[j]];
        if (a.months === b.months || likeness(a.what, b.what) < 0.5) continue;
        const known = a.start.size > 0 && b.start.size > 0;
        if (known ? likeness(a.start, b.start) < 0.6 : a.start.size + b.start.size > 0 || likeness(a.what, b.what) < 0.8) continue;
        const place = (k: Kept) => sectionLabel(doc, doc.paragraphs[k.paraIdx].sectionId);
        return compact([
          finding(doc, "R-PERIOD", {
            title: `The same record is kept for ${a.period} in one place and ${b.period} in another`,
            description: `${place(a)} says ${a.period}, ${place(b)} says ${b.period}, for the same kind of record${known ? " and from the same starting point" : ""}. Nothing says why the two differ.`,
            evidence: [a, b],
            suggestion: "Ask counsel which period applies.",
            question: `The same kind of record is kept for ${a.period} and for ${b.period}. Which period is correct, or what is the difference?`,
          }),
        ]);
      }
    return [];
  },
};
