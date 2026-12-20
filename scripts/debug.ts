// Prints the parsed model and the rule findings for one file. Usage: npx tsx scripts/debug.ts <file>
import fs from "node:fs";
import path from "node:path";
import { analyzeRules } from "@server/analyze";
import { detectFormat } from "@core/parse/extract";

async function main() {
  const file = process.argv[2];
  const format = detectFormat(file)!;
  const r = await analyzeRules(fs.readFileSync(file), path.basename(file), format);
  const show = process.argv.includes("--model");
  if (show) {
    console.log("TYPE", r.doc.docType, "PARAS", r.doc.paragraphs.length);
    console.log("SECTIONS", r.doc.sections.map((s) => s.id).join(" | "));
    console.log("DEFS", r.doc.definitions.map((d) => d.term).join(" | "));
    console.log("REFS", r.doc.crossRefs.map((c) => c.raw).join(" | "));
    console.log("FACTS", r.doc.facts.map((f) => `${f.concept}=${f.value}@${f.sectionId}`).join(" | "));
    console.log("FORM", r.doc.formElements.length, "WARN", r.doc.warnings);
  }
  for (const i of r.issues)
    console.log(`${i.severity} ${i.basis} ${i.category.padEnd(20)} ${i.title}  [${i.evidence.map((e) => e.sectionId).join(",")}]`);
  console.log(r.issues.length, "issues");
}
main();
