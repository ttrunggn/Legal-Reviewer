// End-to-end pipeline: file -> paragraphs -> document model -> rule checks (+ AI checks).
import { randomUUID } from "node:crypto";
import type { AnalysisResult } from "@core/types";
import { extractParagraphs, type SourceFormat } from "@core/parse/extract";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks, sortIssues } from "@core/checks/engine";
import { runAiChecks } from "./ai";
import { simulateInvestorPaths } from "@core/checks/packs/subscription/investor-paths";

export async function parseFile(buffer: Buffer, name: string, format: SourceFormat, id: string = randomUUID()) {
  const { paragraphs, warnings } = await extractParagraphs(buffer, format);
  return buildDocModel(id, name, format, paragraphs, warnings);
}

export async function analyzeRules(buffer: Buffer, name: string, format: SourceFormat, id?: string): Promise<AnalysisResult> {
  const doc = await parseFile(buffer, name, format, id);
  const { issues, packs, errors } = runRuleChecks(doc);
  doc.warnings.push(...errors.map((e) => `Check failed and was skipped: ${e}`));
  const paths = packs.includes("subscription") ? simulateInvestorPaths(doc).paths : [];
  return { doc, issues, checkPacks: packs, ai: { status: "not-run" }, paths };
}

// Rules first, then the AI layer (if configured), which only adds issues the rules did not find.
export async function analyze(
  buffer: Buffer,
  name: string,
  format: SourceFormat,
  opts: { ai: boolean; id?: string },
): Promise<AnalysisResult> {
  const result = await analyzeRules(buffer, name, format, opts.id);
  if (!opts.ai) return { ...result, ai: { status: "not-run" } };
  const ai = await runAiChecks(result.doc, result.issues);
  return { ...result, issues: sortIssues([...result.issues, ...ai.issues]), ai: ai.info };
}
