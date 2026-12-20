// Prints detection quality for each sample against its answer key.
//   npm run eval            rules only, DOCX
//   npm run eval -- --pdf   also score the PDF versions
//   npm run eval -- --ai    include the AI layer (needs OPENAI_API_KEY, or AI_PROVIDER=file for the
//                           findings file; scores from the file are not a measurement of a model)
//   npm test                same as eval, but fails if the dev sample drops below the agreed floor
import { evaluateAll } from "@server/eval/run";

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

async function main() {
  const args = process.argv.slice(2);
  const results = await evaluateAll({ ai: args.includes("--ai"), formats: args.includes("--pdf") ? ["docx", "pdf"] : ["docx"] });
  let failed = false;
  for (const r of results) {
    const s = r.score;
    console.log(`\n== ${r.document} (${r.set}, ${r.format}) ==`);
    console.log(`Completeness (recall): ${s.found}/${s.total} = ${pct(s.recall)}`);
    console.log(`Correctness (precision): ${s.truePositives}/${s.reported} = ${pct(s.precision)}`);
    console.log(
      `Threshold preserved: ${pct(s.thresholdPreserved)} | Basis label correct: ${pct(s.basisAccuracy)} | Severity correct: ${pct(s.severityAccuracy)}`,
    );
    console.log(
      `By expected layer: rule ${s.byLayer.rule.found}/${s.byLayer.rule.total}, ai ${s.byLayer.ai.found}/${s.byLayer.ai.total}, both ${s.byLayer.both.found}/${s.byLayer.both.total}`,
    );
    console.log(
      `AI layer: ${r.ai.status}${r.ai.source === "file" ? " [FINDINGS FILE, not a live model]" : ""}${r.ai.message ? ` (${r.ai.message})` : ""}`,
    );
    for (const it of s.items.filter((i) => !i.found)) console.log(`  MISSED ${it.item.id} [${it.item.layer}] ${it.item.description}`);
    for (const it of s.items.filter((i) => i.found && (!i.basisCorrect || !i.severityCorrect || i.thresholdPreserved === false)))
      console.log(
        `  LABEL ${it.item.id}: expected ${it.item.basis}/${it.item.severity}, got "${it.issueTitle}"${it.thresholdPreserved === false ? " (threshold not preserved)" : ""}`,
      );
    for (const fp of s.falsePositives) console.log(`  EXTRA ${fp.category}: ${fp.title}`);
    if (args.includes("--strict") && r.set === "dev" && r.format === "docx") {
      const ruleRecall = s.byLayer.rule.found / Math.max(s.byLayer.rule.total, 1);
      if (ruleRecall < 0.9 || s.precision < 0.9) failed = true;
    }
  }
  if (failed) {
    console.error("\nFAIL: dev sample below the floor (rule-layer recall 90%, precision 90%).");
    process.exit(1);
  }
}
main();
