// Runs the rule checks (and optionally the AI layer) on every sample that has an answer key,
// and scores each one. Used by the Evaluation page (/api/evaluate) and by `npm run eval`.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { analyze } from "../analyze";
import { score, type GoldSet, type Score } from "@core/eval/score";
import type { AiRunInfo } from "@core/types";

export interface SampleEval {
  document: string;
  set: "dev" | "holdout";
  format: "docx" | "pdf";
  note: string;
  score: Score;
  ai: AiRunInfo;
}

export const SAMPLES_DIR = path.join(process.cwd(), "samples");

export async function evaluateAll(opts: { ai: boolean; formats?: ("docx" | "pdf")[] }): Promise<SampleEval[]> {
  const gtDir = path.join(SAMPLES_DIR, "ground-truth");
  const files = (await readdir(gtDir)).filter((f) => f.endsWith(".json")).sort();
  const out: SampleEval[] = [];
  for (const f of files) {
    const gold = JSON.parse(await readFile(path.join(gtDir, f), "utf8")) as GoldSet;
    for (const format of opts.formats ?? ["docx"]) {
      const file = path.join(SAMPLES_DIR, `${gold.document}.${format}`);
      const buf = await readFile(file);
      const result = await analyze(buf, `${gold.document}.${format}`, format, { ai: opts.ai });
      out.push({ document: gold.document, set: gold.set, format, note: gold.note, score: score(result.issues, gold), ai: result.ai });
    }
  }
  return out;
}
