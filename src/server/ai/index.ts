// Runs the AI layer with the provider chosen by AI_PROVIDER: "openai" (the default), "anthropic",
// or "file" (findings written in advance, read from a file; not a live model).
// To add a provider: implement AiProvider in a new file and add it to PROVIDERS.
import { SYSTEM_PROMPT, buildUserPrompt, postProcessAiIssues } from "@core/checks/ai-layer";
import type { AiRunInfo, DocModel, Issue } from "@core/types";
import { anthropicProvider } from "./anthropic";
import { fileProvider } from "./file";
import { openaiProvider } from "./openai";
import type { AiProvider } from "./provider";

const PROVIDERS: Record<string, AiProvider> = { openai: openaiProvider, anthropic: anthropicProvider, file: fileProvider };

export function aiProvider(): AiProvider {
  return PROVIDERS[(process.env.AI_PROVIDER || "openai").toLowerCase()] ?? openaiProvider;
}
export const isAiConfigured = () => aiProvider().configured();
export const aiModel = () => aiProvider().model;
export const isAiSimulated = () => !!aiProvider().simulated;

const FILE_NOTE = "Findings read from a file written in advance, not from a live model.";

export async function runAiChecks(doc: DocModel, ruleIssues: Issue[]): Promise<{ issues: Issue[]; info: AiRunInfo }> {
  const provider = aiProvider();
  const model = provider.model;
  const source: AiRunInfo["source"] = provider.simulated ? "file" : "model";
  const withNote = (...parts: (string | undefined)[]) =>
    [source === "file" ? FILE_NOTE : "", ...parts].filter(Boolean).join(" ") || undefined;
  if (!provider.configured()) return { issues: [], info: { status: "skipped-no-key", source, model, message: provider.missingKeyMessage } };
  try {
    const out = await provider.review(SYSTEM_PROMPT, buildUserPrompt(doc, ruleIssues), { docName: doc.name });
    if (!out.issues) return { issues: [], info: { status: "error", source, model: out.model, message: withNote(out.note) } };
    const { issues, info } = postProcessAiIssues(doc, out.issues, ruleIssues);
    return { issues, info: { ...info, source, model: out.model, message: withNote(out.note, info.message) } };
  } catch (e) {
    return { issues: [], info: { status: "error", source, model, message: withNote(provider.describeError(e)) } };
  }
}
