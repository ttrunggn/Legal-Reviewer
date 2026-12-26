// What the funds answered, and what it says about the checks:
//   npm run fund-answers                      how often funds confirmed each check, and today's checks run again
//   npm run fund-answers -- answer-key.json   also saves the confirmed problems as an answer key, in the format of
//                                             samples/ground-truth
// Reads the contracts saved by the app, from .data/ or from Supabase (see .env.example). Changes nothing in them.
import { writeFile } from "node:fs/promises";
import { PACKS } from "@core/checks/registry";
import type { GoldSet } from "@core/eval/score";
import { collectPrecedents, runFundEval } from "@core/learning/precedents";
import type { IssueCategory } from "@core/types";
import { getStore } from "@server/store";

const names: Record<string, string> = {
  AI: "The AI",
  ...Object.fromEntries(PACKS.flatMap((p) => p.checks.map((c) => [c.id, c.name]))),
};

async function main() {
  const reviews = await getStore().list();
  const { totals, byCheck } = runFundEval(reviews);
  console.log(
    `${totals.answers} answers. Of the problems the rules found, funds confirmed ${totals.confirmed} and said no change is needed for ${totals.rejected}.`,
  );
  if (totals.confirmed > 0) console.log(`Today's rules still find ${Math.round((totals.recall ?? 0) * 100)}% of the confirmed ones.`);
  if (totals.rejected > 0) console.log(`Today's rules still report ${Math.round((totals.repeatRate ?? 0) * 100)}% of the others.`);
  console.log("");
  for (const c of byCheck) console.log(`${names[c.ruleId] ?? c.ruleId}: ${c.confirmed} confirmed, ${c.rejected} no change needed`);
  const out = process.argv[2];
  if (!out) return;
  const sets = reviews.flatMap((r): GoldSet[] => {
    const confirmed = collectPrecedents([r]).filter((p) => p.answer.outcome === "resolved");
    if (confirmed.length === 0) return [];
    return [
      {
        document: r.fileName,
        set: "holdout",
        note: `Built from the fund's answers on contract ${r.id.slice(0, 8)}: the problems the fund confirmed.`,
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
      },
    ];
  });
  await writeFile(out, JSON.stringify(sets, null, 2));
  console.log(`Saved ${sets.reduce((n, s) => n + s.items.length, 0)} confirmed problems in ${out}.`);
}
main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
