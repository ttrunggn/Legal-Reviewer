// Where each problem stands in the contract: the exact words, the spot where something is missing, or
// nowhere at all. Both views of a contract (all of it with notes beside it, and only the problems) read this,
// so a problem has the same number and the same places in both.
import type { Issue, Review, Section } from "../types";
import { where } from "./export";
import { valuesOf } from "./workflow";

export interface Place {
  kind: "words" | "missing"; // missing: nothing to mark, so a line is put after this paragraph
  para: number;
  from: number; // words only
  to: number;
  where: string; // "Section 2.2", "Annex A / Part B"
}
export interface Placed {
  issue: Issue;
  n: number; // counted from the top of the contract
  places: Place[]; // empty: the problem has no place in the text
  claimed?: number; // the paragraph the AI named, for a quote that is not in the contract
  invented: string[]; // words the AI quoted that are not in the contract
}

// These quote the start of the document only because every finding needs a quote; the words are not wrong.
const quotesNothing = (i: Issue) => i.ruleId === "S-PACKAGE" || (i.ruleId === "R-CUT" && i.title.startsWith("Page "));

// "Annex C is referenced but not attached": it belongs after Annex B, or at the end of the file.
function missingAfter(review: Review, i: Issue): number | null {
  const { paragraphs, sections, definitions } = review.result.doc;
  const last = paragraphs.length - 1;
  const quoted = i.evidence.filter((e) => e.found !== false).map((e) => e.paraIdx);
  const tops = sections.filter((s) => s.parentId === null).sort((a, b) => a.paraIdx - b.paraIdx);
  const endOf = (s: Section) => (tops.find((t) => t.paraIdx > s.paraIdx)?.paraIdx ?? paragraphs.length) - 1;
  if (i.ruleId === "S-PACKAGE" || i.ruleId === "S-FORM") return last;
  if (i.ruleId === "R-ATTACH") {
    if (/only a pointer/.test(i.title)) return quoted[0];
    const m = i.title.match(/^(Annex|Exhibit|Schedule|Appendix) (\w+) is referenced/i);
    const same = m && tops.filter((s) => s.kind === m[1].toLowerCase() && order(s.number) < order(m[2]));
    const before = same && same.sort((a, b) => order(a.number) - order(b.number)).at(-1);
    return before ? endOf(before) : last;
  }
  if (i.ruleId === "R-CUT" && !quotesNothing(i)) return quoted[0];
  if (i.ruleId === "R-NUMBER" && / skips a number /.test(i.title)) return quoted[0] - 1;
  if (i.ruleId === "S-SIGN") return quoted.at(-1) ?? null;
  if (i.ruleId === "S-TAX") return quoted[0];
  if (i.ruleId === "S-AML-COVERAGE") {
    const list = tops.findLast((s) => /\bAML\b|KYC|anti-money laundering/i.test(`${s.label} ${s.title}`));
    const line = paragraphs.findLast((p) => /\b(passport|certificate of (?:formation|incorporation)|beneficial owner)/i.test(p.text));
    return list ? endOf(list) : (line?.idx ?? null);
  }
  if (i.category === "undefined-term") {
    // In the list of definitions, by the alphabet; a contract without such a list has no one place for it.
    const term = i.title.match(/^"(.+?)"/)?.[1].toLowerCase();
    const bySection = Map.groupBy(
      definitions.filter((d) => d.style === "means"),
      (d) => d.sectionId,
    );
    const list = [...bySection.values()].sort((a, b) => b.length - a.length)[0] ?? [];
    if (!term || list.length < 3) return null;
    return list.filter((d) => d.term.toLowerCase() < term).at(-1)?.paraIdx ?? list[0].paraIdx - 1;
  }
  return null;
}
const order = (x: string) => (/^\d+$/.test(x) ? Number(x) : [...x.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0));

function placesOf(review: Review, i: Issue): Place[] {
  const paras = review.result.doc.paragraphs;
  const values = valuesOf(i);
  const places: Place[] = quotesNothing(i)
    ? []
    : i.evidence.flatMap((e) => {
        const at = e.found === false ? -1 : (paras[e.paraIdx]?.text.indexOf(e.quote) ?? -1);
        if (at < 0) return [];
        // In a long sentence about two values that disagree, only the value is marked.
        const value = e.quote.length > 60 ? values.find((v) => e.quote.includes(v)) : undefined;
        const from = at + (value ? e.quote.indexOf(value) : 0);
        return [{ kind: "words" as const, para: e.paraIdx, from, to: from + (value ?? e.quote).length, where: where(e.sectionId) }];
      });
  const after = missingAfter(review, i);
  if (after !== null && after >= 0) places.push({ kind: "missing", para: after, from: 0, to: 0, where: "the place where it is missing" });
  return places;
}

// Every problem with its places, in the order of the contract. The ones without a place come first.
export function placed(review: Review): Placed[] {
  const all = review.result.issues.map((issue) => {
    const missed = issue.evidence.filter((e) => e.found === false);
    return { issue, n: 0, places: placesOf(review, issue), claimed: missed[0]?.paraIdx, invented: missed.map((e) => e.quote) };
  });
  // Where a problem is met first when reading from the top.
  const top = (p: Placed) => Math.min(...p.places.map((x) => x.para + (x.kind === "missing" ? 0.99 : x.from / 1e6)));
  return all.sort((a, b) => (a.places.length ? top(a) : -1) - (b.places.length ? top(b) : -1)).map((p, k) => ({ ...p, n: k + 1 }));
}

// What is wrong and why, from the quoted words. For values that disagree, each place with what it says.
export function whyOf(i: Issue): string {
  const values = valuesOf(i);
  const says = i.ruleId === "R-FACT" ? i.evidence.map((e) => ({ at: where(e.sectionId), v: values.find((v) => e.quote.includes(v)) })) : [];
  if (says.length > 1 && says.every((s) => s.v))
    return `${says.map((s) => `${s.at} says ${s.v}`).join(", and ")}. Only one can go into the online form.`;
  return i.description;
}

// One paragraph cut into pieces: each piece with the marks that cover it, the shortest first.
export interface Mark {
  from: number;
  to: number;
  id: string;
  label: string; // the small sign at the end of the marked words
  place: number;
}
export function pieces(text: string, marks: Mark[]): { text: string; marks: Mark[]; ends: Mark[] }[] {
  const cuts = [...new Set([0, text.length, ...marks.flatMap((m) => [m.from, m.to])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((from, k) => {
    const to = cuts[k + 1];
    const over = marks.filter((m) => m.from <= from && m.to >= to).sort((a, b) => a.to - a.from - (b.to - b.from));
    return { text: text.slice(from, to), marks: over, ends: over.filter((m) => m.to === to) };
  });
}

// Where each note in the margin goes: level with its words, one under the other when there is no room. The
// open one (`on`, or -1) is always level with its words, so the ones above it move up when they have to.
export function level(words: number[], heights: number[], on: number, gap = 8): number[] {
  const want = words.map((t) => Math.max(0, t));
  const tops = [...want];
  const down = (from: number) => {
    for (let k = Math.max(1, from); k < tops.length; k++) tops[k] = Math.max(tops[k], tops[k - 1] + heights[k - 1] + gap);
  };
  down(1);
  if (on < 0) return tops;
  for (let k = on; k < tops.length; k++) tops[k] = want[k];
  for (let k = on - 1; k >= 0; k--) tops[k] = Math.min(tops[k], tops[k + 1] - heights[k] - gap);
  if (tops[0] >= 0) down(on + 1);
  else {
    // No room above: from the top down.
    tops[0] = 0;
    down(1);
  }
  return tops;
}
