// What a signature is worth on the next version of the document. It stays only when nothing the section
// says, and nothing it depends on, has changed. Otherwise the section opens again and shows the changed
// and affected sentences, so nobody has to read the rest a second time.
import { sentences } from "../parse/facts";
import { sectionRange } from "../checks/util";
import type { CrossRef, DocModel, Issue, Reread, Review, SignOff, Signature } from "../types";
import { CHECKLIST_VERSION } from "./items";
import { paragraphsOf, readingSections, sectionsOf, textKey, type ReadingSection } from "./sections";
import { emptySignOff } from "./state";

const plain = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const list = (xs: string[]) => Array.from(new Set(xs)).join(", ");

type Mark = Reread["marks"][number];

// Positions in `now` that have no partner in `before`, and paragraphs of `before` that are gone.
function diff(before: string[], now: string[]): { added: number[]; gone: string[] } {
  const len = Array.from({ length: before.length + 1 }, () => new Array<number>(now.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i--)
    for (let j = now.length - 1; j >= 0; j--)
      len[i][j] = before[i] === now[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const added: number[] = [];
  const gone: string[] = [];
  let [i, j] = [0, 0];
  while (i < before.length || j < now.length) {
    if (i < before.length && j < now.length && before[i] === now[j]) {
      i++;
      j++;
    } else if (j >= now.length || (i < before.length && len[i + 1][j] >= len[i][j + 1])) gone.push(before[i++]);
    else added.push(j++);
  }
  return { added, gone };
}

const bag = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9$%.,]+/g) ?? []);
function likeness(a: string, b: string): number {
  const [x, y] = [bag(a), bag(b)];
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.max(1, x.size + y.size - both);
}

// The changed text of a section. A paragraph that was only edited shows its new sentences, not all of it.
function changes(doc: DocModel, s: ReadingSection, before: string[]): { marks: Mark[]; removed: string[]; newWords: number } {
  const now = paragraphsOf(doc, s);
  const { added, gone } = diff(before, now);
  const removed = [...gone];
  let newWords = 0;
  const marks = added.flatMap((at): Mark[] => {
    const paraIdx = s.from + at;
    const old = [...gone].sort((a, b) => likeness(b, now[at]) - likeness(a, now[at]))[0];
    if (!old || likeness(old, now[at]) < 0.3) {
      newWords += words(now[at]);
      return [{ paraIdx, changed: true, why: "New in this version" }];
    }
    const known = new Set(sentences(old));
    const fresh = sentences(now[at]).filter((x) => !known.has(x));
    const k = removed.indexOf(old);
    if (k >= 0) removed.splice(k, 1); // it was edited, not removed
    newWords += fresh.reduce((n, x) => n + words(x), 0);
    if (fresh.length === 0) return [{ paraIdx, changed: true, why: "A sentence was taken out here" }];
    return fresh.map((x) => ({ paraIdx, changed: true, why: "Changed", words: x }));
  });
  return { marks, removed, newWords };
}

// The text a reference points to, or null when this document has no such place.
function targetText(doc: DocModel, ref: CrossRef): string | null {
  const s = doc.sections.find((x) => x.kind === ref.kind && x.number === ref.target);
  if (s) return paragraphsOf(doc, { from: s.paraIdx, to: sectionRange(doc, s.id)[1] }).join("\n");
  const whole = readingSections(doc).find((x) => x.id === ref.target || x.id === `Article ${ref.target}`);
  return whole ? paragraphsOf(doc, whole).join("\n") : null;
}

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
const VALUES = [
  /(?:US\$|U\.S\.\s?\$|\$|€|£)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion))?/g,
  /\d+(?:\.\d+)?\s?%/g,
  new RegExp(String.raw`\b${MONTH}\s+\d{1,2},?\s+\d{4}\b`, "g"),
  /\b\d{1,3}\)?\s+(?:Business\s+|calendar\s+)?(?:days|months|years)\b/gi,
];
const valuesIn = (text: string) =>
  new Set(
    VALUES.flatMap((re) => text.match(re) ?? []).map((v) =>
      v
        .replace(/[\s)]+/g, " ")
        .replace(/\.$/, "")
        .toLowerCase(),
    ),
  );

const findingKey = (i: Issue) => `${i.ruleId}|${i.category}|${i.evidence.map((e) => plain(e.quote)).join("|")}`;
const OVERRIDES = /\b(?:notwithstanding|except as|subject to)\b/i;
const OVERRIDES_ALL = /\bnotwithstanding\s+(?:anything|any(?:\s+other)?\s+provision)/i;

const label = (s: ReadingSection) => s.label;

// Finds the earlier section a new one comes from: the same number if there is one, otherwise the same words.
function earlierSection(s: ReadingSection, now: string, old: { s: ReadingSection; text: string }[]) {
  return (
    old.find((o) => o.s.id === s.id && likeness(o.text, now) > 0.2) ??
    old.find((o) => o.text === now) ??
    old.find((o) => s.title && o.s.title.toLowerCase() === s.title.toLowerCase())
  );
}

export function carryOver(prev: Review, next: Review): SignOff {
  const out: SignOff = {
    ...emptySignOff(),
    basedOn: { reviewId: prev.id, fileName: prev.fileName, createdAt: prev.createdAt },
  };
  const [was, now] = [prev.result.doc, next.result.doc];
  const oldSections = readingSections(was).map((s) => ({ s, text: paragraphsOf(was, s).join("\n") }));
  const sections = readingSections(now);
  const textOf = new Map(sections.map((s) => [s.id, paragraphsOf(now, s).join("\n")]));

  // Terms whose definition is not the same as before.
  const defs = (d: DocModel) => {
    const m = new Map<string, string>();
    for (const x of d.definitions) m.set(x.term, `${m.get(x.term) ?? ""}|${plain(x.definition)}`);
    return m;
  };
  const [oldDefs, newDefs] = [defs(was), defs(now)];
  const movedTerms = Array.from(new Set([...oldDefs.keys(), ...newDefs.keys()])).filter((t) => oldDefs.get(t) !== newDefs.get(t));

  // New or changed paragraphs anywhere, to see whether one of them overrides a section elsewhere.
  const oldParas = new Set(was.paragraphs.map((p) => plain(p.text)));
  const newParas = now.paragraphs.filter((p) => !oldParas.has(plain(p.text)));

  for (const s of sections) {
    const text = textOf.get(s.id)!;
    const old = earlierSection(s, text, oldSections);
    const signature = old && prev.signOff.sections[old.s.id];
    if (!old || !signature || signature.textKey !== textKey(was, old.s)) continue; // nobody read it before: read it all

    const oldFindings = prev.result.issues.filter((i) => sectionsOf([old.s], i).length > 0);
    const findings = next.result.issues.filter((i) => sectionsOf([s], i).length > 0);
    const reread = compare();
    if (reread) {
      out.reread[s.id] = reread;
      continue;
    }
    const kept: Signature = {
      ...signature,
      textKey: textKey(now, s),
      open: findings.map((i) => i.id),
      settled: [],
      keptFrom: signature.keptFrom ?? { reviewId: prev.id, fileName: prev.fileName },
    };
    out.sections[s.id] = kept;

    function compare(): Reread | null {
      if (was.format !== now.format) {
        const why = `The file changed from ${was.format.toUpperCase()} to ${now.format.toUpperCase()}, so the app cannot tell what is new.`;
        return { by: signature!.by, all: true, reasons: [why], marks: [], removed: [] };
      }
      const reasons: string[] = [];
      const c = changes(now, s, paragraphsOf(was, old!.s));
      const marks = [...c.marks];
      let all = false;
      if (c.marks.length > 0) reasons.push("Its text changed.");
      else if (c.removed.length > 0) reasons.push("Text was removed.");
      if (c.newWords > s.words / 2) {
        all = true;
        reasons.push("More than half of it is new, so read it in full.");
      }

      const affected = (test: (sentence: string) => boolean, why: string) => {
        for (let i = s.from; i < s.to; i++)
          for (const x of sentences(plain(now.paragraphs[i].text)))
            if (test(x) && !marks.some((m) => m.paraIdx === i && (!m.words || m.words === x)))
              marks.push({ paraIdx: i, changed: false, why, words: x });
      };

      const terms = movedTerms.filter((t) => new RegExp(`\\b${escape(t)}\\b`).test(text));
      for (const t of terms) affected((x) => new RegExp(`\\b${escape(t)}\\b`).test(x), `“${t}” is now defined differently`);
      if (terms.length > 0) reasons.push(`A term it uses is defined differently: ${list(terms)}.`);

      const inside = (r: CrossRef) =>
        now.sections.some((x) => x.kind === r.kind && x.number === r.target && x.paraIdx >= s.from && x.paraIdx < s.to);
      const outside = now.crossRefs.filter(
        (r) => r.paraIdx >= s.from && r.paraIdx < s.to && !inside(r) && targetText(was, r) !== targetText(now, r),
      );
      for (const r of outside) affected((x) => x.includes(r.raw), `${r.raw} changed`);
      if (outside.length > 0) reasons.push(`Something it refers to changed: ${list(outside.map((r) => r.raw))}.`);

      const mine = valuesIn(text);
      const lost = oldSections.flatMap((o) => {
        if (o.s.id === old!.s.id) return [];
        const same = sections.find((x) => x.id === o.s.id);
        const [before, after] = [valuesIn(o.text), valuesIn(same ? textOf.get(same.id)! : "")];
        return [...before].filter((v) => mine.has(v) && !after.has(v)).map((v) => ({ v, where: label(o.s) }));
      });
      for (const { v, where } of lost) affected((x) => valuesIn(x).has(v), `“${v}” changed in ${where}`);
      if (lost.length > 0)
        reasons.push(`An amount, date or period it shares changed elsewhere: ${list(lost.map((x) => `${x.v} in ${x.where}`))}.`);

      const known = new Set(oldFindings.map(findingKey));
      const fresh = findings.filter((i) => !known.has(findingKey(i)));
      const again =
        signature!.kind === "signed" ? findings.filter((i) => i.severity === "S1" && known.has(findingKey(i)) && !fresh.includes(i)) : [];
      for (const i of [...fresh, ...again])
        for (const e of i.evidence)
          if (e.paraIdx >= s.from && e.paraIdx < s.to && !marks.some((m) => m.paraIdx === e.paraIdx))
            marks.push({ paraIdx: e.paraIdx, changed: false, why: i.title, words: e.quote });
      if (fresh.length > 0) reasons.push(`${fresh.length} new problem${fresh.length === 1 ? "" : "s"} on it.`);
      if (again.length > 0) reasons.push("A problem that stops the form has to be decided again in this version.");

      const over = newParas.filter(
        (p) =>
          (p.idx < s.from || p.idx >= s.to) &&
          OVERRIDES.test(p.text) &&
          (OVERRIDES_ALL.test(p.text) ||
            now.crossRefs.some(
              (r) =>
                r.paraIdx === p.idx &&
                (r.target === s.id || r.target.startsWith(`${s.id}.`) || `${r.kind} ${r.target}`.toLowerCase() === s.id.toLowerCase()),
            )),
      );
      if (over.length > 0) {
        all = true;
        const from = list(over.map((p) => label(sections.find((x) => p.idx >= x.from && p.idx < x.to)!)));
        reasons.push(`New text in ${from} can override it, so read it in full.`);
      }
      if (signature!.checklist !== CHECKLIST_VERSION) {
        all = true;
        reasons.push("The list of things to check has changed since it was read.");
      }
      return reasons.length > 0
        ? { by: signature!.by, all, reasons, marks: marks.sort((a, b) => a.paraIdx - b.paraIdx), removed: c.removed }
        : null;
    }
  }
  return out;
}

// How much there is to read again, in words, for the audit trail and the section list.
export function rereadWords(doc: DocModel, s: ReadingSection, r: Reread): number {
  if (r.all) return s.words;
  const seen = new Map<number, Set<string>>();
  for (const m of r.marks) seen.set(m.paraIdx, (seen.get(m.paraIdx) ?? new Set()).add(m.words ?? doc.paragraphs[m.paraIdx].text));
  return [...seen.values()].reduce((n, set) => n + [...set].reduce((k, x) => k + words(x), 0), 0);
}

// What the comparison did, for the audit trail.
export function carryText(prev: Review, next: Review): string {
  const { sections, reread } = next.signOff;
  const all = readingSections(next.result.doc);
  const names = (test: (id: string) => boolean) => all.filter((s) => test(s.id)).map((s) => s.label);
  const [kept, again] = [names((id) => !!sections[id]), names((id) => !!reread[id])];
  const total = all.reduce((n, s) => n + s.words, 0);
  const toRead = all.reduce((n, s) => n + (sections[s.id] ? 0 : reread[s.id] ? rereadWords(next.result.doc, s, reread[s.id]) : s.words), 0);
  return [
    `Compared with ${prev.fileName}, reviewed ${prev.createdAt.slice(0, 10)}.`,
    kept.length > 0
      ? `Signatures and readings kept, because nothing they depend on changed: ${kept.join(", ")}.`
      : "No signature could be kept.",
    again.length > 0 ? `Opened again: ${again.join(", ")}.` : "",
    `${toRead} of ${total} words to read. The signature for the whole contract never carries over.`,
  ]
    .filter(Boolean)
    .join(" ");
}
