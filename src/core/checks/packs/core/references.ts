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

export const missingAttachments: CheckDef = {
  id: "R-ATTACH",
  pack: "core",
  name: "Referenced annex, exhibit or schedule is missing",
  description:
    "Every Annex, Exhibit, Schedule or Appendix mentioned in the text must be attached. A missing attachment blocks digitization because its fields cannot be built.",
  categories: ["missing-attachment"],
  run: ({ doc }) => {
    const missing = new Map<string, { paraIdx: number; quote: string }[]>();
    for (const ref of doc.crossRefs) {
      if (!["annex", "exhibit", "schedule", "appendix"].includes(ref.kind)) continue;
      if (sectionExists(doc, ref.kind, ref.target, ref.paraIdx)) continue;
      const label = `${capitalize(ref.kind)} ${ref.target}`;
      missing.set(label, [...(missing.get(label) ?? []), { paraIdx: ref.paraIdx, quote: ref.raw }]);
    }
    return compact(
      Array.from(missing, ([label, ev]) =>
        makeIssue(doc, {
          ruleId: "R-ATTACH",
          category: "missing-attachment",
          basis: "A",
          severity: "S1",
          resolution: "counsel",
          title: `${label} is referenced but not attached`,
          description: `${label} is mentioned ${ev.length} time(s) but is not part of the document. Its content cannot be digitized until it is received.`,
          evidence: ev.slice(0, 3),
          suggestion: `Request ${label} from the client or counsel before digitizing.`,
          counselQuestion: `${label} is referenced but was not included in the package. Please provide it, or confirm the reference should be removed.`,
        }),
      ),
    );
  },
};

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
  description: "Checks that articles, sections, annexes, parts and lettered clauses (a), (b), (c) run in sequence without gaps or repeats.",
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
    // Lettered clauses inside each section: (a), (b), ... or (i), (ii), ...
    for (const s of doc.sections.filter((x) => x.kind === "section" || x.kind === "part")) {
      const [start, end] = sectionRange(doc, s.id);
      const items: { label: string; number: string; paraIdx: number; quote: string }[] = [];
      for (let i = start; i < end; i++) {
        const m = doc.paragraphs[i].text.match(/^\(([a-z]{1,4})\)\s/);
        if (m) items.push({ label: `(${m[1]})`, number: m[1], paraIdx: i, quote: `(${m[1]})` });
      }
      if (items.length < 2) continue;
      const roman = items[0].number === "i" && items[1]?.number === "ii";
      issues.push(...sequenceIssues(doc, items, roman ? "subclause-roman" : "subclause-alpha", sectionLabel(doc, s.id)));
    }
    return compact(issues);
  },
};
