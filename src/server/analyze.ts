// End-to-end pipeline: file -> paragraphs -> document model -> rule checks (+ AI checks).
import { randomUUID } from "node:crypto";
import type { AnalysisResult } from "@core/types";
import { extractParagraphs, type SourceFormat } from "@core/parse/extract";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks, sortIssues } from "@core/checks/engine";
import { runAiChecks, savedReading } from "./ai";
import { simulateInvestorPaths } from "@core/checks/packs/subscription/investor-paths";

export async function parseFile(buffer: Buffer, name: string, format: SourceFormat, id: string = randomUUID()) {
  const { paragraphs, warnings, picturePages } = await extractParagraphs(buffer, format);
  return { ...buildDocModel(id, name, format, paragraphs, warnings), ...(picturePages ? { picturePages } : {}) };
}

export async function analyzeRules(buffer: Buffer, name: string, format: SourceFormat, id?: string): Promise<AnalysisResult> {
  const doc = await parseFile(buffer, name, format, id);
  const { issues, packs, errors } = runRuleChecks(doc);
  doc.warnings.push(...errors.map((e) => `Check failed and was skipped: ${e}`));
  const paths = packs.includes("subscription") ? simulateInvestorPaths(doc).paths : [];
  return { doc, issues, checkPacks: packs, ai: { status: "not-run" }, paths };
}

// Rules first, then the AI, which only adds issues the rules did not find: the saved result of a sample, or a
// live model that this waits for (the command line). In the app a live model runs in the background instead
// (see reading.ts).
export async function analyze(
  buffer: Buffer,
  name: string,
  format: SourceFormat,
  opts: { ai: "saved" | "live" | false; id?: string },
): Promise<AnalysisResult> {
  const result = await analyzeRules(buffer, name, format, opts.id);
  if (!opts.ai) return { ...result, ai: { status: "not-run" } };
  const ai = await (opts.ai === "saved" ? savedReading : runAiChecks)(result.doc, result.issues);
  return {
    ...result,
    issues: sortIssues([...result.issues, ...ai.issues]),
    ai: ai.info,
    ...(ai.readings ? { readings: ai.readings } : {}),
  };
}
