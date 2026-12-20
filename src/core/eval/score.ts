// Scores findings against a hand-made answer key (gold set), following the Regulation-to-Eval
// quality metrics: completeness (recall), correctness (precision), threshold preserved, label accuracy.
import type { Issue, IssueCategory } from "../types";

export interface GoldItem {
  id: string;
  categories: IssueCategory[];
  anchors: string[]; // distinctive text; a finding matches if it quotes or names one of these
  basis: "A" | "B" | "C";
  severity: "S1" | "S2" | "S3";
  layer: "rule" | "ai" | "both"; // which layer is expected to catch it
  thresholds?: string[]; // values a correct finding must carry over exactly
  description: string;
}
export interface GoldSet {
  document: string;
  set: "dev" | "holdout";
  note: string;
  items: GoldItem[];
}

export interface ItemResult {
  item: GoldItem;
  found: boolean;
  issueId?: string;
  issueTitle?: string;
  thresholdPreserved?: boolean;
  basisCorrect?: boolean;
  severityCorrect?: boolean;
}

export interface Score {
  total: number;
  found: number;
  reported: number;
  truePositives: number;
  recall: number; // "completeness": share of planted errors found
  precision: number; // "correctness": share of findings that are real planted errors
  thresholdPreserved: number | null; // share of found threshold items whose finding keeps the exact values
  basisAccuracy: number | null;
  severityAccuracy: number | null;
  byLayer: Record<"rule" | "ai" | "both", { total: number; found: number }>;
  items: ItemResult[];
  falsePositives: { id: string; title: string; category: string; layer: string }[];
  needsReview: { reported: number; matched: number }; // AI findings whose quote was not found
}

const textOf = (i: Issue) => [i.title, i.description, ...i.evidence.map((e) => e.quote)].join(" \u2016 ").toLowerCase();
const digits = (s: string) => s.replace(/[$,\s]|US|USD/g, "").toLowerCase();

export function matches(issue: Issue, item: GoldItem): boolean {
  if (!item.categories.includes(issue.category)) return false;
  const t = textOf(issue);
  return item.anchors.some((a) => t.includes(a.toLowerCase()));
}

// Findings marked "needs human review" (quote not found) are scored separately: they are not
// counted as found or as false alarms, because a person must check them before they count.
export function score(allIssues: Issue[], gold: GoldSet): Score {
  const issues = allIssues.filter((i) => !i.needsReview);
  const unverified = allIssues.filter((i) => i.needsReview);
  const items: ItemResult[] = gold.items.map((item) => {
    const hit = issues.find((i) => matches(i, item));
    if (!hit) return { item, found: false };
    const t = textOf(hit);
    const td = digits(t);
    return {
      item,
      found: true,
      issueId: hit.id,
      issueTitle: hit.title,
      thresholdPreserved: item.thresholds ? item.thresholds.every((v) => t.includes(v.toLowerCase()) || td.includes(digits(v))) : undefined,
      basisCorrect: hit.basis === item.basis,
      severityCorrect: hit.severity === item.severity,
    };
  });
  const tp = issues.filter((i) => gold.items.some((g) => matches(i, g)));
  const fps = issues.filter((i) => !gold.items.some((g) => matches(i, g)));
  const found = items.filter((r) => r.found);
  const withThreshold = found.filter((r) => r.thresholdPreserved !== undefined);
  const ratio = (n: number, d: number) => (d === 0 ? null : n / d);
  const byLayer = { rule: { total: 0, found: 0 }, ai: { total: 0, found: 0 }, both: { total: 0, found: 0 } };
  for (const r of items) {
    byLayer[r.item.layer].total++;
    if (r.found) byLayer[r.item.layer].found++;
  }
  return {
    total: gold.items.length,
    found: found.length,
    reported: issues.length,
    truePositives: tp.length,
    recall: found.length / Math.max(gold.items.length, 1),
    precision: issues.length ? tp.length / issues.length : 1,
    thresholdPreserved: ratio(withThreshold.filter((r) => r.thresholdPreserved).length, withThreshold.length),
    basisAccuracy: ratio(found.filter((r) => r.basisCorrect).length, found.length),
    severityAccuracy: ratio(found.filter((r) => r.severityCorrect).length, found.length),
    byLayer,
    items,
    falsePositives: fps.map((i) => ({ id: i.id, title: i.title, category: i.category, layer: i.layer })),
    needsReview: { reported: unverified.length, matched: unverified.filter((i) => gold.items.some((g) => matches(i, g))).length },
  };
}
