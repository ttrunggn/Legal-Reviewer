import { readFileSync } from "node:fs";
import path from "node:path";
import { analyzeRules } from "@server/analyze";
import { applyAction } from "@core/review/workflow";
import { emptySignOff, viewItems, viewSections } from "@core/signoff/state";
import type { AnalysisResult, Review } from "@core/types";

export const sample = (name: string) => readFileSync(path.join(process.cwd(), "samples", name));

export async function analyzeSample(name: string): Promise<AnalysisResult> {
  return analyzeRules(sample(name), name, name.endsWith(".pdf") ? "pdf" : "docx");
}

export function reviewOf(result: AnalysisResult, id = "t", fileName = "x.docx"): Review {
  return {
    schemaVersion: 3,
    id,
    createdAt: "",
    createdBy: "T",
    fileName,
    result,
    decisions: {},
    checklists: [],
    signOff: emptySignOff(),
    audit: [],
  };
}

// What a reader does after deciding the findings: reads every section, signs the ones nothing blocks, and,
// when `whole` is asked for, checks the items of the whole package and signs it.
export function readAll(input: Review, whole = false, actor = "Reader"): Review {
  let r = input;
  const run = (a: Parameters<typeof applyAction>[2]) => (r = applyAction(r, actor, a).review);
  for (const s of viewSections(r))
    if (s.left) run({ type: "sign-section", sectionId: s.id, as: s.blocking.length > 0 ? "read" : "signed" });
  if (whole) {
    for (const i of viewItems(r)) if (i.item.scope === "document" && i.reason) run({ type: "check-item", itemId: i.item.id });
    run({ type: "sign-package" });
  }
  return r;
}
