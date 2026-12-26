// Reads one document with the rules and the live AI layer, outside the app, to measure a model on a
// document that should not be put on the public site. Costs one AI reading each time.
//   npm run read -- path/to/contract.pdf [result.json]
// Uses the same settings as the app (the provider's key). Nothing is saved except the
// result file, which holds the findings, the model's raw answer, the tokens and the time.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectFormat } from "@core/parse/extract";
import { aiModel, isAiLive, runAiChecks } from "@server/ai";
import { analyzeRules } from "@server/analyze";

async function main() {
  const [file, out = "ai-reading.json"] = process.argv.slice(2);
  const format = file && detectFormat(file);
  if (!format) throw new Error("Give the path of a PDF, Word (.docx) or text file.");
  if (!isAiLive()) throw new Error("No live model: set its key in the environment (see .env.example).");
  const { doc, issues: rules } = await analyzeRules(await readFile(file), path.basename(file), format);
  console.log(`${doc.name}: ${doc.paragraphs.length} paragraphs, ${rules.length} rule finding(s). Asking ${aiModel()}…`);
  const start = Date.now();
  const { issues, info, raw, readings } = await runAiChecks(doc, rules);
  const seconds = Math.round((Date.now() - start) / 1000);
  await writeFile(out, JSON.stringify({ document: doc.name, seconds, info, rules, ai: issues, readings, raw }, null, 2));
  if (info.status !== "ok") throw new Error(`The AI did not read the document: ${info.message}`);
  console.log(`${issues.length} AI finding(s), ${info.needsReview} with a quote that was not found. ${info.message ?? ""}`);
  for (const i of issues) console.log(`  ${i.severity} ${i.evidence.map((e) => e.sectionId ?? "?").join(", ")}: ${i.title}`);
  console.log(`${seconds} s, ${info.tokens?.input} tokens in, ${info.tokens?.output} out (${info.model}). Saved in ${out}.`);
}
main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
