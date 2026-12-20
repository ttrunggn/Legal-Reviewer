import { readFileSync } from "node:fs";
import path from "node:path";
import { analyzeRules } from "@server/analyze";
import type { AnalysisResult, Review } from "@core/types";

export const sample = (name: string) => readFileSync(path.join(process.cwd(), "samples", name));

export async function analyzeSample(name: string): Promise<AnalysisResult> {
  return analyzeRules(sample(name), name, name.endsWith(".pdf") ? "pdf" : "docx");
}

export function reviewOf(result: AnalysisResult, id = "t", fileName = "x.docx"): Review {
  return { schemaVersion: 2, id, createdAt: "", createdBy: "T", fileName, result, decisions: {}, checklists: [], audit: [] };
}
