// Structure checks: cross-references, missing attachments, numbering.
import type { DocModel, Issue, Section } from "../../../types";
import { capitalize } from "../../../parse/structure";
import { compact, makeIssue, sectionLabel, sectionRange, type CheckDef } from "../../util";

function sectionExists(doc: DocModel, kind: string, target: string, fromPara: number): Section | undefined {
  if (kind === "section") return doc.sections.find((s) => s.kind === "section" && s.number === target);
  if (kind === "article") return doc.sections.find((s) => s.kind === "article" && s.number === target);
  if (kind === "part") {
    // Prefer a Part in the same annex as the reference.
    const here = doc.paragraphs[fromPara]?.sectionId ?? "";
    const annex = here.split(" / ")[0];
    return (
      doc.sections.find((s) => s.kind === "part" && s.number === target && s.parentId === annex) ??
      doc.sections.find((s) => s.kind === "part" && s.number === target)
    );
  }
  return doc.sections.find((s) => s.kind === kind && s.number === target);
}

function siblings(doc: DocModel, kind: string, target: string): string[] {
  if (kind === "section") {
    const prefix = target.split(".").slice(0, -1).join(".");
    return doc.sections.filter((s) => s.kind === "section" && s.number.split(".").slice(0, -1).join(".") === prefix).map((s) => s.number);
  }
  return doc.sections.filter((s) => s.kind === kind).map((s) => s.number);
}

function hasSubclause(doc: DocModel, section: Section, sub: string): boolean {
  const [start, end] = sectionRange(doc, section.id);
  const re = new RegExp(String.raw`(^|\s|;)\(${sub}\)\s`);
  for (let i = start; i < end; i++) if (re.test(doc.paragraphs[i].text)) return true;
  return false;
}

export const crossReferences: CheckDef = {
  id: "R-XREF",
  pack: "core",
  name: "Cross-reference points to nothing",
  description:
    "Checks every internal reference (Section 4.1(h), Article IV, Part F) against the sections, clauses and parts that actually exist. References to statutes ('Section 2(a)(51) of the Investment Company Act') are skipped.",
  categories: ["broken-reference"],
  run: ({ doc }) => {
    const issues: (Issue | null)[] = [];
    const reported = new Set<string>();
    for (const ref of doc.crossRefs) {
      if (["annex", "exhibit", "schedule", "appendix"].includes(ref.kind)) continue; // handled by R-ATTACH
      const key = `${ref.kind}:${ref.target}:${ref.subclause ?? ""}:${ref.paraIdx}`;
      if (reported.has(key)) continue;
      const target = sectionExists(doc, ref.kind, ref.target, ref.paraIdx);
      const p = doc.paragraphs[ref.paraIdx];
      if (!target) {
        reported.add(key);
        const sib = siblings(doc, ref.kind, ref.target);
        issues.push(
          makeIssue(doc, {
            ruleId: "R-XREF",
            category: "broken-reference",
            basis: "A",
            severity: "S2",
            resolution: "reviewer",
            title: `${ref.raw} does not exist`,
            description: `${sectionLabel(doc, p.sectionId)} refers to ${ref.raw}, but the document has no such ${ref.kind}.${sib.length ? ` Existing: ${sib.join(", ")}.` : ""}`,
            evidence: [{ paraIdx: ref.paraIdx, quote: ref.kind === "section" ? ref.target : ref.raw }],
            suggestion: "Point the reference to the intended provision, or add the missing provision.",
            counselQuestion: `${sectionLabel(doc, p.sectionId)} refers to ${ref.raw}, which does not exist. Which provision was intended?`,
          }),
        );
        continue;
      }
      if (ref.subclause && !hasSubclause(doc, target, ref.subclause)) {
        reported.add(key);
        issues.push(
          makeIssue(doc, {
            ruleId: "R-XREF",
            category: "broken-reference",
            basis: "A",
            severity: "S2",
            resolution: "reviewer",
            title: `${ref.raw} does not exist`,
            description: `${sectionLabel(doc, p.sectionId)} refers to clause (${ref.subclause}) of Section ${ref.target}, but Section ${ref.target} has no clause (${ref.subclause}).`,
            evidence: [{ paraIdx: ref.paraIdx, quote: `${ref.target}(${ref.subclause})` }],
            suggestion: `Check which clause of Section ${ref.target} was intended.`,
            counselQuestion: `${sectionLabel(doc, p.sectionId)} refers to Section ${ref.target}(${ref.subclause}), which does not exist. Which clause was intended?`,
          }),
        );
      }
    }
    return compact(issues);
  },
};

const POINTER_RE =
  /[[(]\s*(?:see attached|(?:to be )?attached(?: separately| hereto| behind)?|to come|to be (?:provided|inserted|added)|provided separately)\s*\.?[\])]/i;

export const missingAttachments: CheckDef = {
  id: "R-ATTACH",
  pack: "core",
  name: "Referenced annex, exhibit or schedule is missing",
  description:
    "Every Annex, Exhibit, Schedule or Appendix mentioned in the text must be attached. A missing attachment, or a page that only says '[See attached]', stops the online form because its fields cannot be built.",
  categories: ["missing-attachment"],
  run: ({ doc }) => {
    const missing = new Map<string, { paraIdx: number; quote: string }[]>();
    for (const ref of doc.crossRefs) {
      if (!["annex", "exhibit", "schedule", "appendix"].includes(ref.kind)) continue;
      if (sectionExists(doc, ref.kind, ref.target, ref.paraIdx)) continue;
      const label = `${capitalize(ref.kind)} ${ref.target}`;
      missing.set(label, [...(missing.get(label) ?? []), { paraIdx: ref.paraIdx, quote: ref.raw }]);
    }
    // The heading is there, but the page only says "[See attached]" or "[To be attached]".
    const empty = doc.sections
      .filter((s) => ["annex", "exhibit", "schedule", "appendix"].includes(s.kind))
      .flatMap((s) => {
        const [start, end] = sectionRange(doc, s.id);
        const body = doc.paragraphs.slice(start, end);
        const pointer = body.flatMap((p) => {
          const m = p.text.match(POINTER_RE);
          return m ? [{ paraIdx: p.idx, quote: m[0] }] : [];
        })[0];
        const words = body
          .map((p) => p.text)
          .join(" ")
          .split(/\s+/).length;
        return pointer && words <= 40 ? [{ s, pointer }] : [];
      });
    const pointers = empty.map(({ s, pointer }) =>
      makeIssue(doc, {
        ruleId: "R-ATTACH",
        category: "missing-attachment",
        basis: "A",
        severity: "S1",
        resolution: "counsel",
        title: `${s.label} is only a pointer: its content is not in the file`,
        description: `The page for ${s.label} says "${pointer.quote}" and nothing else. Its content cannot go into the online form until it arrives.`,
        evidence: [pointer],
        suggestion: `Request ${s.label} from the client or counsel before the online form is built.`,
        counselQuestion: `${s.label} says "${pointer.quote}", but nothing is attached in the file we received. Please send it.`,
      }),
    );
    return compact([
      ...pointers,
      ...missingForms(doc),
      ...Array.from(missing, ([label, ev]) =>
        makeIssue(doc, {
          ruleId: "R-ATTACH",
          category: "missing-attachment",
          basis: "A",
          severity: "S1",
          resolution: "counsel",
          title: `${label} is referenced but not attached`,
          description: `${label} is mentioned ${ev.length === 1 ? "once" : `${ev.length} times`} but is not part of the document. Its content cannot go into the online form until it arrives.`,
          evidence: ev.slice(0, 3),
          suggestion: `Request ${label} from the client or counsel before the online form is built.`,
          counselQuestion: `${label} is mentioned but was not in the files we received. Please send it, or confirm the mention should be removed.`,
        }),
      ),
    ]);
  },
};

// A form that the text calls attached, such as "the Tax Supplement attached hereto",
// with no page in the file that carries the name.
const FORM_NAME_RE =
  /(?:[A-Z][\w&'’/-]*\s+(?:(?:of|and|for)\s+(?=[A-Z]))?){1,6}?(?:Questionnaire|Supplement|Form|Certificate|Certification|Addendum|Acknowledge?ment|Statement|Notice)\b/g;
function missingForms(doc: DocModel): (Issue | null)[] {
  const titles = [
    ...doc.sections.map((s) => s.title),
    ...doc.paragraphs
      .filter((p) => p.text.length <= 120 && !/[.;,:]$/.test(p.text) && /^[A-Z]/.test(p.text))
      .filter((p) => !/^SIGNATURE PAGE/.test(doc.paragraphs[p.idx - 1]?.text ?? "")) // the second line of that title
      .map((p) => p.text),
  ]
    .filter((t) => !/signature page/i.test(t))
    .map((t) => t.toLowerCase());
  const found = new Map<string, { paraIdx: number; quote: string }[]>();
  for (const p of doc.paragraphs) {
    for (const m of p.text.matchAll(
      /\battached\s+(?:hereto|to this [A-Z]\w+(?: [A-Z]\w+)?)\b(?!\s+as\s+(?:an?\s+)?(?:Annex|Exhibit|Schedule|Appendix))/g,
    )) {
      const before = p.text
        .slice(Math.max(0, m.index - 220), m.index)
        .split(/[.;(]\s/)
        .pop()!;
      for (const f of before.matchAll(FORM_NAME_RE)) {
        const name = f[0].replace(/^(?:The|Each|Any)\s+/, "");
        if (titles.some((t) => t.includes(name.toLowerCase()))) continue;
        const known = [...found.keys()].find((k) => k.endsWith(name) || name.endsWith(k)) ?? name;
        found.set(known, [...(found.get(known) ?? []), { paraIdx: p.idx, quote: name }]);
      }
    }
  }
  return Array.from(found, ([name, ev]) =>
    makeIssue(doc, {
      ruleId: "R-ATTACH",
      category: "missing-attachment",
      basis: "A",
      severity: "S1",
      resolution: "counsel",
      title: `${name} is said to be attached but is not in the file`,
      description: `${sectionLabel(doc, doc.paragraphs[ev[0].paraIdx].sectionId)} says the ${name} is attached and part of this document, but no page has that title. Its fields cannot go into the online form until it is received.`,
      evidence: ev.slice(0, 3),
      suggestion: `Request the ${name} from the client or counsel before the online form is built.`,
      counselQuestion: `The ${name} is described as attached, but it was not in the file we received. Please send it.`,
      confidence: 0.8,
    }),
  );
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function ordinal(kind: string, number: string): number {
  if (/^\d+$/.test(number)) return Number(number);
  if (kind === "subclause-roman") return ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"].indexOf(number) + 1;
  return LETTERS.indexOf(number.toUpperCase()) + 1;
}

function sequenceIssues(
  doc: DocModel,
  items: { label: string; number: string; paraIdx: number; quote: string }[],
  kind: string,
  groupName: string,
): (Issue | null)[] {
  const out: (Issue | null)[] = [];
  for (let i = 1; i < items.length; i++) {
    const prev = ordinal(kind, items[i - 1].number);
    const cur = ordinal(kind, items[i].number);
    if (cur === prev + 1) continue;
    const what = cur === prev ? "is repeated" : cur > prev + 1 ? "skips a number" : "is out of order";
    const expected =
      kind === "section"
        ? items[i - 1].label.replace(/\d+$/, String(prev + 1))
        : kind.startsWith("subclause")
          ? `(${expectedLabel(kind, prev + 1)})`
          : expectedLabel(kind, prev + 1);
    out.push(
      makeIssue(doc, {
        ruleId: "R-NUMBER",
        category: "numbering",
        basis: "A",
        severity: "S3",
        resolution: "reviewer",
        title: `Numbering ${what} in ${groupName}: ${items[i - 1].label} is followed by ${items[i].label}`,
        description: `Expected ${expected} after ${items[i - 1].label}. A gap often means a clause was deleted, and other references may still point to the old numbers.`,
        evidence: [{ paraIdx: items[i].paraIdx, quote: items[i].quote }],
        suggestion: "Confirm whether a provision is missing. If not, renumber and update every cross-reference.",
      }),
    );
  }
  return out;
}
// ---------- nested clause labels ----------

const ROMAN_LOW = [
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
  "xiii",
  "xiv",
  "xv",
  "xvi",
  "xvii",
  "xviii",
  "xix",
  "xx",
];
type Style = "alpha" | "roman" | "upper" | "digit";

// What a label can stand for. "(i)" is both the ninth letter and roman one; "(aa)" follows "(z)".
function readings(label: string): { style: Style; n: number }[] {
  if (/^\d+$/.test(label)) return [{ style: "digit", n: Number(label) }];
  const same = new Set(label).size === 1;
  const n = LETTERS.indexOf(label[0].toUpperCase()) + 1 + 26 * (label.length - 1);
  if (/^[A-Z]+$/.test(label)) return same ? [{ style: "upper", n }] : [];
  const out: { style: Style; n: number }[] = [];
  if (same) out.push({ style: "alpha", n });
  const roman = ROMAN_LOW.indexOf(label) + 1;
  // "(ii)" is roman two unless it follows "(hh)"; the likelier reading comes first.
  if (roman) out.splice(label.length > 1 ? 0 : 1, 0, { style: "roman", n: roman });
  return out;
}

function labelFor(style: Style, n: number): string {
  if (style === "digit") return String(n);
  if (style === "roman") return ROMAN_LOW[n - 1] ?? String(n);
  const letter = LETTERS[(n - 1) % 26].repeat(Math.ceil(n / 26));
  return style === "upper" ? letter : letter.toLowerCase();
}

// Walks the labels with a stack of open levels: a label either continues an open level or opens a new one.
function nestedSequenceIssues(doc: DocModel, items: { label: string; paraIdx: number }[], groupName: string): (Issue | null)[] {
  const out: (Issue | null)[] = [];
  let open: { style: Style; n: number }[] = [];
  for (const item of items) {
    const options = readings(item.label);
    if (options.length === 0) continue;
    let level = -1;
    let next: { style: Style; n: number } | undefined;
    for (let i = open.length - 1; i >= 0 && !next; i--) {
      next = options.find((o) => o.style === open[i].style && o.n === open[i].n + 1);
      level = i;
    }
    if (next) {
      open = [...open.slice(0, level), next];
      continue;
    }
    // "(i)" under "(a)" opens a list; so does "(A)" under "(i)".
    const first = [...options].reverse().find((o) => o.n === 1 && !open.some((l) => l.style === o.style && l.n === 1));
    if (first) {
      open = [...open, first];
      continue;
    }
    for (let i = open.length - 1; i >= 0 && !next; i--) {
      next = options.find((o) => o.style === open[i].style);
      level = i;
    }
    if (!next) {
      open = [...open, options[0]]; // the start of this list stands inside another paragraph
      continue;
    }
    const prev = open[level];
    // The labels before this one stand inside the paragraph above ("... (iv) any trust; (v) any agency"),
    // so this is the same sentence continued on a new line.
    const above = doc.paragraphs[item.paraIdx - 1]?.text ?? "";
    if (options.some((o) => o.n > 1 && above.includes(` (${labelFor(o.style, o.n - 1)}) `))) continue;
    const what = next.n === prev.n ? "is repeated" : next.n > prev.n ? "skips a number" : "is out of order";
    const before = `(${labelFor(prev.style, prev.n)})`;
    out.push(
      makeIssue(doc, {
        ruleId: "R-NUMBER",
        category: "numbering",
        basis: "A",
        severity: "S3",
        resolution: "reviewer",
        title: `Numbering ${what} in ${groupName}: ${before} is followed by (${item.label})`,
        description: `Expected (${labelFor(prev.style, prev.n + 1)}) after ${before}. A gap often means a clause was deleted, and other references may still point to the old numbers.`,
        evidence: [{ paraIdx: item.paraIdx, quote: `(${item.label})` }],
        suggestion: "Confirm whether a provision is missing. If not, renumber and update every cross-reference.",
      }),
    );
    open = [...open.slice(0, level), next];
  }
  return out;
}

function expectedLabel(kind: string, n: number): string {
  if (kind === "subclause-roman") return ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"][n - 1] ?? String(n);
  if (kind === "subclause-alpha") return LETTERS[n - 1]?.toLowerCase() ?? String(n);
  if (kind === "letter") return LETTERS[n - 1] ?? String(n);
  return String(n);
}

export const numbering: CheckDef = {
  id: "R-NUMBER",
  pack: "core",
  name: "Numbering gap, repeat or wrong order",
  description:
    "Checks that articles, sections, annexes, parts and lettered clauses (a), (b), (c) run in sequence without gaps or repeats, and that an (a) inside a sentence has a (b).",
  categories: ["numbering"],
  run: ({ doc }) => {
    const issues: (Issue | null)[] = [];
    const quoteOf = (s: Section) =>
      doc.paragraphs[s.paraIdx].text
        .split(/\s+/)
        .slice(0, s.kind === "section" ? 1 : 2)
        .join(" ");
    // Articles, and attachments of each kind
    for (const kind of ["article", "annex", "exhibit", "schedule", "appendix"] as const) {
      const list = doc.sections.filter((s) => s.kind === kind);
      issues.push(
        ...sequenceIssues(
          doc,
          list.map((s) => ({ label: s.label, number: s.number, paraIdx: s.paraIdx, quote: quoteOf(s) })),
          kind === "article" ? "number" : "letter",
          `${kind}s`,
        ),
      );
    }
    // Parts within each attachment
    const partGroups = new Map<string, Section[]>();
    for (const s of doc.sections.filter((x) => x.kind === "part"))
      partGroups.set(s.parentId ?? "", [...(partGroups.get(s.parentId ?? "") ?? []), s]);
    for (const [parent, list] of partGroups)
      issues.push(
        ...sequenceIssues(
          doc,
          list.map((s) => ({ label: s.label, number: s.number, paraIdx: s.paraIdx, quote: quoteOf(s) })),
          "letter",
          parent || "parts",
        ),
      );
    // Numbered sections, grouped by parent number (2.1, 2.2 ... / 2.1.1, 2.1.2 ...)
    const secGroups = new Map<string, Section[]>();
    for (const s of doc.sections.filter((x) => x.kind === "section")) {
      const scope = s.id.includes(" / ") ? s.id.split(" / ")[0] : "";
      const key = `${scope}|${s.number.split(".").slice(0, -1).join(".")}`;
      secGroups.set(key, [...(secGroups.get(key) ?? []), s]);
    }
    for (const [key, list] of secGroups) {
      const items = list.map((s) => ({ label: s.number, number: s.number.split(".").pop()!, paraIdx: s.paraIdx, quote: quoteOf(s) }));
      issues.push(...sequenceIssues(doc, items, "section", `Section ${key.split("|")[1]}.x`));
    }
    // Lettered clauses inside each section: (a), (b), ... with (i), (ii) or (A), (B) nested under them.
    const firstClause = new Set<number>(); // a clause belongs to the innermost section only
    for (const s of [...doc.sections].reverse().filter((x) => x.kind === "section" || x.kind === "part")) {
      const [start, end] = sectionRange(doc, s.id);
      const items: { label: string; paraIdx: number }[] = [];
      for (let i = start; i < end; i++) {
        const m = doc.paragraphs[i].text.match(/^\(([a-z]{1,5}|[A-Z]{1,2}|\d{1,2})\)\s/);
        if (m && !firstClause.has(i)) items.push({ label: m[1], paraIdx: i });
      }
      items.forEach((x) => firstClause.add(x.paraIdx));
      if (items.length >= 2) issues.push(...nestedSequenceIssues(doc, items, sectionLabel(doc, s.id)));
    }
    issues.push(...danglingClauses(doc));
    return compact(issues);
  },
};

// "an investor that (a) is a pension plan.": an (a) with no (b).
function danglingClauses(doc: DocModel): (Issue | null)[] {
  const pairs = [
    ["a", "b"],
    ["i", "ii"],
    ["A", "B"],
    ["x", "y"],
  ];
  return doc.paragraphs.flatMap((p) => {
    for (const [first, second] of pairs) {
      const hits = Array.from(
        p.text.matchAll(
          new RegExp(String.raw`(?<=[a-z,:;]\s)\(${first}\)\s+(?!(?:through|to|and|or|above|below|of)\b)[a-z]\w*(?:\s+\S+){0,3}`, "g"),
        ),
      );
      if (hits.length !== 1 || p.text.includes(`(${second})`)) continue;
      const before = p.text.slice(0, hits[0].index);
      if (/\b(?:clauses?|paragraphs?|subsections?|sections?|items?|parts?|box|boxes|and|or|to|through)\s*$/i.test(before)) continue;
      if (doc.paragraphs[p.idx + 1]?.text.includes(`(${second})`)) continue; // the list goes on below
      return [
        makeIssue(doc, {
          ruleId: "R-NUMBER",
          category: "numbering",
          basis: "A",
          severity: "S3",
          resolution: "reviewer",
          title: `(${first}) with no (${second}) in ${sectionLabel(doc, p.sectionId)}`,
          description: `The sentence starts a list at (${first}) but has no (${second}). A second condition may have been deleted.`,
          evidence: [{ paraIdx: p.idx, quote: hits[0][0] }],
          suggestion: `Confirm whether a condition (${second}) is missing. If not, delete "(${first})".`,
          confidence: 0.75,
        }),
      ];
    }
    return [];
  });
}
