// Findings-file "provider": reads AI findings written in advance from a JSON file instead of calling
// a model. Select it with AI_PROVIDER=file. It exists so the AI layer can be shown (for example in
// a presentation, or in tests) without an API key.
//
// It is NOT a model and its findings are NOT a measurement of any model. Everything it returns goes
// through exactly the same safeguards as a real model's answer (postProcessAiIssues in
// src/core/checks/ai-layer.ts): every quote is checked against the document, a finding whose quote
// is not found is kept but marked "needs human review", and findings the rules already made are
// merged. The UI, the audit trail and the evaluation say plainly that the findings came from a file.
//
// Env: AI_FINDINGS_FILE (default samples/demo/ai-findings.json). File format: an object whose keys
// are document file names, each holding a list of findings in the AI output format (see
// AiOutputSchema). A "note" key, if present, describes where the findings came from. A document is
// matched by its exact file name, or by its name without the extension (so the Word and PDF copies
// of a sample share one entry).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod/v4";
import { AiOutputSchema, type RawAiIssue } from "@core/checks/ai-layer";
import type { AiProvider } from "./provider";

export const DEFAULT_FINDINGS_FILE = path.join("samples", "demo", "ai-findings.json");

const findingsPath = () => path.resolve(process.cwd(), process.env.AI_FINDINGS_FILE || DEFAULT_FINDINGS_FILE);
const stem = (name: string) => name.toLowerCase().replace(/\.(docx|pdf|txt)$/, "");

const FileSchema = z.record(z.string(), z.unknown());

export async function readFindingsFile(file: string): Promise<Record<string, RawAiIssue[]>> {
  const json = FileSchema.parse(JSON.parse(await readFile(file, "utf8")));
  const out: Record<string, RawAiIssue[]> = {};
  for (const [doc, value] of Object.entries(json)) {
    if (doc === "note") continue;
    const parsed = AiOutputSchema.shape.issues.safeParse(value);
    if (!parsed.success) throw new Error(`The findings file entry for "${doc}" is not in the AI output format: ${parsed.error.message}`);
    out[doc] = parsed.data;
  }
  return out;
}

export function findingsFor(all: Record<string, RawAiIssue[]>, docName: string): RawAiIssue[] | null {
  if (all[docName]) return all[docName];
  const key = Object.keys(all).find((k) => stem(k) === stem(docName));
  return key ? all[key] : null;
}

export const fileProvider: AiProvider = {
  id: "file",
  label: "Findings file (not a live model)",
  simulated: true,
  get model() {
    return `findings file ${path.basename(findingsPath())}`;
  },
  configured: () => existsSync(findingsPath()),
  get missingKeyMessage() {
    return `AI_PROVIDER=file, but the findings file was not found at ${findingsPath()}. Set AI_FINDINGS_FILE.`;
  },
  async review(_system, _user, ctx) {
    const model = this.model;
    const found = findingsFor(await readFindingsFile(findingsPath()), ctx.docName);
    if (!found) return { issues: [], model, note: `The findings file has no entry for ${ctx.docName}, so no AI findings were added.` };
    return { issues: found, model };
  },
  describeError(e) {
    if (e instanceof SyntaxError) return `The findings file is not valid JSON: ${e.message}`;
    return (e as Error).message;
  },
};
