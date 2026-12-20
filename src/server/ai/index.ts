// Runs the AI layer with the provider chosen by AI_PROVIDER ("openai", the default, or "anthropic").
// To add a provider: implement AiProvider in a new file and add it to PROVIDERS.
import { SYSTEM_PROMPT, buildUserPrompt, postProcessAiIssues } from "@core/checks/ai-layer";
import type { AiRunInfo, DocModel, Issue } from "@core/types";
import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import type { AiProvider } from "./provider";

const PROVIDERS: Record<string, AiProvider> = { openai: openaiProvider, anthropic: anthropicProvider };

export function aiProvider(): AiProvider {
  return PROVIDERS[(process.env.AI_PROVIDER || "openai").toLowerCase()] ?? openaiProvider;
}
export const isAiConfigured = () => aiProvider().configured();
export const aiModel = () => aiProvider().model;

export async function runAiChecks(doc: DocModel, ruleIssues: Issue[]): Promise<{ issues: Issue[]; info: AiRunInfo }> {
  const provider = aiProvider();
  const model = provider.model;
  if (!provider.configured()) return { issues: [], info: { status: "skipped-no-key", model, message: provider.missingKeyMessage } };
  try {
    const out = await provider.review(SYSTEM_PROMPT, buildUserPrompt(doc, ruleIssues));
    if (!out.issues) return { issues: [], info: { status: "error", model: out.model, message: out.note } };
    const { issues, info } = postProcessAiIssues(doc, out.issues, ruleIssues);
    return { issues, info: { ...info, model: out.model } };
  } catch (e) {
    return { issues: [], info: { status: "error", model, message: provider.describeError(e) } };
  }
}
