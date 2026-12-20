// Runs the deterministic checks on a document model, then merges duplicates and sorts.
import type { DocModel, Issue } from "../types";
import { packsFor } from "./registry";

const SEV_ORDER = { S1: 0, S2: 1, S3: 2 } as const;

export function runRuleChecks(doc: DocModel): { issues: Issue[]; packs: string[]; errors: string[] } {
  const packs = packsFor(doc);
  const issues: Issue[] = [];
  const errors: string[] = [];
  for (const pack of packs) {
    for (const check of pack.checks) {
      try {
        issues.push(...check.run({ doc }));
      } catch (e) {
        // One broken check must not stop the others.
        errors.push(`${check.id}: ${(e as Error).message}`);
      }
    }
  }
  return { issues: sortIssues(dedupe(issues)), packs: packs.map((p) => p.id), errors };
}

// Two issues are duplicates when they share a category and overlap on the same paragraph text.
export function dedupe(issues: Issue[]): Issue[] {
  const kept: Issue[] = [];
  for (const issue of issues) {
    const dup = kept.find(
      (k) =>
        k.category === issue.category &&
        k.evidence.some((a) =>
          issue.evidence.some((b) => a.paraIdx === b.paraIdx && (a.quote.includes(b.quote) || b.quote.includes(a.quote))),
        ),
    );
    if (dup) {
      if (SEV_ORDER[issue.severity] < SEV_ORDER[dup.severity]) Object.assign(dup, { severity: issue.severity });
      continue;
    }
    kept.push(issue);
  }
  return kept;
}

export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || (a.evidence[0]?.paraIdx ?? 0) - (b.evidence[0]?.paraIdx ?? 0),
  );
}
