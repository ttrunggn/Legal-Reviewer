// Runs the deterministic checks on a document model, then merges duplicates and sorts.
import type { DocModel, Issue } from "../types";
import { aboutThePackage } from "../signoff/sections";
import { packsFor } from "./registry";
import { SEV_ORDER, sortIssues } from "./util";

export { sortIssues };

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

// Two issues are duplicates when they share a category and overlap on the same paragraph text. One rule
// that says two different things about the same words means both, and a finding about the whole package
// quotes the first line only for want of a better one: two missing parts are two problems.
export function dedupe(issues: Issue[]): Issue[] {
  const kept: Issue[] = [];
  for (const issue of issues) {
    const dup = kept.find(
      (k) =>
        k.category === issue.category &&
        (k.ruleId !== issue.ruleId || k.title === issue.title) &&
        !aboutThePackage(k) &&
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
