// An AI provider takes the system prompt and the user prompt and returns the model's proposed
// issues in the shape of AiOutputSchema. Everything else (prompt, safeguards, merging with rule
// findings) is shared and lives in src/core/checks/ai-layer.ts.
import type { RawAiIssue } from "@core/checks/ai-layer";

export interface AiProviderResult {
  issues: RawAiIssue[] | null; // null when the reply could not be read or the model declined
  model: string; // the model that answered
  note?: string; // why issues is null, or a remark about an empty answer
}

export interface AiReviewContext {
  docName: string; // the document's file name
}

export interface AiProvider {
  id: "openai" | "anthropic" | "file";
  label: string;
  model: string;
  // true when the findings do not come from a live model (the findings-file provider). The UI and
  // the evaluation then say so, so nobody reads them as a measurement of a model.
  simulated?: boolean;
  configured(): boolean;
  missingKeyMessage: string;
  review(system: string, user: string, ctx: AiReviewContext): Promise<AiProviderResult>;
  describeError(e: unknown): string;
}
