import type { Basis, DocModel, Evidence, Issue, IssueCategory, Resolution, Severity } from "../types";

export interface CheckContext {
  doc: DocModel;
}

export interface CheckDef {
  id: string; // e.g. "R-XREF"
  pack: "core" | "subscription" | "side-letter";
  name: string;
  description: string; // plain English, written into docs/CHECKS.md
  categories: IssueCategory[];
  run: (ctx: CheckContext) => Issue[];
}

// A pack groups the checks for one kind of contract.
export interface PackDef {
  id: string;
  name: string;
  appliesTo: string; // written into docs/CHECKS.md
  applies: (doc: DocModel) => boolean;
  checks: CheckDef[];
}

export function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export const SEV_ORDER = { S1: 0, S2: 1, S3: 2 } as const;

// Most severe first, then in document order.
export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || (a.evidence[0]?.paraIdx ?? 0) - (b.evidence[0]?.paraIdx ?? 0),
  );
}

export interface IssueInput {
  ruleId: string;
  category: IssueCategory;
  basis: Basis;
  severity: Severity;
  resolution: Resolution;
  title: string;
  description: string;
  evidence: { paraIdx: number; quote: string }[];
  suggestion: string;
  fix?: Issue["fix"];
  confidence?: number;
  counselQuestion?: string;
  layer?: Issue["layer"];
  about?: string; // tells apart findings of one rule that quote the same words, such as two missing parts
}

// Every issue must cite text that really exists in the document. Evidence whose quote is not
// found in the cited paragraph is dropped; an issue with no verified evidence is not created.
export function makeIssue(doc: DocModel, input: IssueInput): Issue | null {
  const evidence: Evidence[] = [];
  for (const e of input.evidence) {
    const verified = verifyQuote(doc, e.paraIdx, e.quote);
    if (verified) evidence.push(verified);
  }
  if (evidence.length === 0) return null;
  const key = `${input.ruleId}|${input.category}|${evidence.map((e) => `${e.paraIdx}:${e.quote}`).join("|")}${input.about ? `|${input.about}` : ""}`;
  return {
    id: `${input.ruleId}-${hash(key)}`,
    docId: doc.id,
    layer: input.layer ?? "rule",
    ruleId: input.ruleId,
    category: input.category,
    basis: input.basis,
    severity: input.severity,
    resolution: input.resolution,
    title: input.title,
    description: input.description,
    evidence,
    suggestion: input.suggestion,
    fix: input.fix,
    confidence: input.confidence ?? 0.9,
    counselQuestion: input.counselQuestion,
  };
}

const norm = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

// Returns the evidence with the quote exactly as it appears in the document, or null.
export function verifyQuote(doc: DocModel, paraIdx: number, quote: string): Evidence | null {
  const p = doc.paragraphs[paraIdx];
  const q = norm(quote);
  if (!q) return null;
  const tryPara = (idx: number): Evidence | null => {
    const para = doc.paragraphs[idx];
    if (!para) return null;
    const t = norm(para.text);
    const exact = t.search(new RegExp(String.raw`(?<![\w])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\w])`)); // "Fund", not the "fund" in "private fund"
    const at = exact !== -1 ? exact : t.toLowerCase().indexOf(q.toLowerCase());
    if (at === -1) return null;
    return { paraIdx: idx, sectionId: para.sectionId, quote: t.slice(at, at + q.length) };
  };
  if (p) {
    const hit = tryPara(paraIdx);
    if (hit) return hit;
  }
  // The AI layer sometimes cites the wrong paragraph number: accept the quote if it occurs
  // in exactly one paragraph of the document.
  const hits = doc.paragraphs.map((x) => tryPara(x.idx)).filter((x): x is Evidence => !!x);
  return hits.length === 1 ? hits[0] : null;
}

export function compact<T>(xs: (T | null | undefined)[]): T[] {
  return xs.filter((x): x is T => x != null);
}

export function sectionLabel(doc: DocModel, sectionId: string | null): string {
  if (!sectionId) return "the preamble";
  const s = doc.sections.find((x) => x.id === sectionId);
  if (!s) return sectionId;
  if (s.kind === "section") return `Section ${sectionId}`;
  return sectionId;
}

// Paragraph range [start, end) covered by a section, up to the next section of the same or higher level.
export function sectionRange(doc: DocModel, sectionId: string): [number, number] {
  const i = doc.sections.findIndex((s) => s.id === sectionId);
  const s = doc.sections[i];
  const depth = (x: typeof s) =>
    x.kind === "section" ? 10 + x.number.split(".").length : x.kind === "part" ? 5 : x.kind === "article" ? 3 : 1;
  let end = doc.paragraphs.length;
  for (let j = i + 1; j < doc.sections.length; j++) {
    if (depth(doc.sections[j]) <= depth(s)) {
      end = doc.sections[j].paraIdx;
      break;
    }
  }
  return [s.paraIdx, end];
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
