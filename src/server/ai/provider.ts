// An AI provider takes the system prompt and the user prompt and returns the model's proposed
// issues in the shape of AiOutputSchema. Everything else (prompt, safeguards, merging with rule
// findings) is shared and lives in src/core/checks/ai-layer.ts.
import type { RawAiIssue } from "@core/checks/ai-layer";

export interface AiProviderResult {
  issues: RawAiIssue[] | null; // null when the reply could not be read or the model declined
  model: string; // the model that answered
  note?: string; // why issues is null
}

export interface AiProvider {
  id: "openai" | "anthropic";
  label: string;
  model: string;
  configured(): boolean;
  missingKeyMessage: string;
  review(system: string, user: string): Promise<AiProviderResult>;
  describeError(e: unknown): string;
}
