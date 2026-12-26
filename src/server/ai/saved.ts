// The AI results of the sample documents. An AI read them beforehand with the app's own instructions, and a
// selection was saved in samples/demo/ai-findings.json, so that a sample opens at once and costs nothing.
// They go through the same safeguards as a live answer (see src/core/checks/ai-layer.ts).
//
// The file holds, by the name of the document, a list of findings in the AI's answer format, and under
// "evidence" what was read for each item of the checklist. "note" says where they came from. The Word and
// the PDF copy of a sample share one entry.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod/v4";
import { FindingsSchema, ReadingsSchema, type RawAiIssue, type RawAiReading } from "@core/checks/ai-layer";

export const SAVED_RESULTS = path.join("samples", "demo", "ai-findings.json");

const stem = (name: string) => name.toLowerCase().replace(/\.(docx|pdf|txt)$/, "");
const FileSchema = z.record(z.string(), z.unknown());
const open = async (file: string) => FileSchema.parse(JSON.parse(await readFile(file, "utf8")));

export async function readFindings(file = SAVED_RESULTS): Promise<Record<string, RawAiIssue[]>> {
  const { note: _note, evidence: _evidence, ...documents } = await open(file);
  return z.record(z.string(), FindingsSchema).parse(documents);
}
export async function readEvidence(file = SAVED_RESULTS): Promise<Record<string, RawAiReading[]>> {
  const { evidence = {} } = await open(file);
  return z.record(z.string(), ReadingsSchema).parse(evidence);
}
export const entryFor = <T>(all: Record<string, T[]>, docName: string): T[] | null =>
  all[Object.keys(all).find((k) => stem(k) === stem(docName)) ?? ""] ?? null;

export async function savedAnswer(docName: string): Promise<{ issues: RawAiIssue[]; readings?: RawAiReading[] } | null> {
  const issues = entryFor(await readFindings(), docName);
  return issues && { issues, readings: entryFor(await readEvidence(), docName) ?? undefined };
}
