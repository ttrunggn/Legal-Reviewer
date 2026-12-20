// Downloads the fund answers as golden sets in the same format as samples/ground-truth, so they can
// be scored with the same scorer (src/core/eval/score.ts). Only fund-confirmed problems become items.
import { collectPrecedents } from "@core/learning/precedents";
import { getStore } from "@server/store";
import type { GoldSet } from "@core/eval/score";
import type { IssueCategory } from "@core/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const reviews = await getStore().list();
  const sets: GoldSet[] = [];
  for (const r of reviews) {
    const confirmed = collectPrecedents([r]).filter((p) => p.answer.outcome === "resolved");
    if (confirmed.length === 0) continue;
    sets.push({
      document: r.fileName,
      set: "holdout",
      note: `Built from the fund's answers on review ${r.id.slice(0, 8)}. Items are problems the fund confirmed and resolved.`,
      items: confirmed.map((p, n) => {
        const issue = r.result.issues.find((i) => i.id === p.issueId)!;
        return {
          id: `F${String(n + 1).padStart(2, "0")}`,
          categories: [p.category as IssueCategory],
          anchors: p.quotes,
          basis: issue.basis,
          severity: issue.severity,
          layer: p.ruleId === "AI" ? "ai" : "rule",
          description: `${p.title}. Fund: ${p.answer.note}`,
        };
      }),
    });
  }
  return new Response(JSON.stringify(sets, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="fund-answer-golden-set.json"' },
  });
}
