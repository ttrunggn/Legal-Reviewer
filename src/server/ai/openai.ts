// OpenAI provider (default). Uses the Responses API with a strict JSON schema.
// Env: OPENAI_API_KEY (required), OPENAI_MODEL (default below). OPENAI_BASE_URL, read by the SDK,
// points it at any OpenAI-compatible server, for example a model run in-house.
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { AiOutputSchema } from "@core/checks/ai-layer";
import type { AiProvider } from "./provider";

// Ethan's pick: mid-range GPT model (about US$0.12 per 50-page review at December 2026 prices).
export const OPENAI_DEFAULT_MODEL = "gpt-6.2-sol";

export const openaiProvider: AiProvider = {
  id: "openai",
  label: "OpenAI",
  get model() {
    return process.env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL;
  },
  configured: () => !!process.env.OPENAI_API_KEY,
  missingKeyMessage: "Set OPENAI_API_KEY to enable the AI check layer.",
  async review(system, user) {
    const client = new OpenAI();
    const response = await client.responses.parse({
      model: this.model,
      instructions: system,
      max_output_tokens: 32000, // room for the model's reasoning plus a long list of findings
      input: user,
      text: { format: zodTextFormat(AiOutputSchema, "review_issues") },
    });
    const parsed = response.output_parsed;
    return parsed
      ? { issues: parsed.issues, model: response.model || this.model }
      : { issues: null, model: this.model, note: "The AI response could not be read (it may have declined or been cut off)." };
  },
  describeError(e) {
    if (e instanceof OpenAI.AuthenticationError) return "The OpenAI API key was rejected.";
    if (e instanceof OpenAI.RateLimitError) return "OpenAI rate limit or quota reached. Try again later.";
    if (e instanceof OpenAI.APIError) return `OpenAI API error ${e.status}: ${e.message}`;
    return (e as Error).message;
  },
};
