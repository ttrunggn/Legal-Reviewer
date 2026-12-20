// Anthropic (Claude) provider. Select it with AI_PROVIDER=anthropic.
// Env: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (default below), ANTHROPIC_EFFORT (low|medium|high).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiOutputSchema } from "@core/checks/ai-layer";
import type { AiProvider } from "./provider";

export const ANTHROPIC_DEFAULT_MODEL = "claude-opus-5-5";

export const anthropicProvider: AiProvider = {
  id: "anthropic",
  label: "Anthropic Claude",
  get model() {
    return process.env.ANTHROPIC_MODEL || ANTHROPIC_DEFAULT_MODEL;
  },
  configured: () => !!process.env.ANTHROPIC_API_KEY,
  missingKeyMessage: "Set ANTHROPIC_API_KEY to enable the AI check layer with Claude.",
  async review(system, user) {
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: this.model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // if the model declines, the API retries on a fallback model
      output_config: {
        effort: (process.env.ANTHROPIC_EFFORT as "low" | "medium" | "high" | undefined) || "high",
        format: betaZodOutputFormat(AiOutputSchema),
      },
      system,
      messages: [{ role: "user", content: user }],
    });
    if (response.stop_reason === "refusal")
      return { issues: null, model: response.model, note: "The model declined to review this document." };
    const parsed = response.parsed_output;
    return parsed
      ? { issues: parsed.issues, model: response.model }
      : { issues: null, model: response.model, note: "The AI response could not be read." };
  },
  describeError(e) {
    if (e instanceof Anthropic.AuthenticationError) return "The Anthropic API key was rejected.";
    if (e instanceof Anthropic.RateLimitError) return "Anthropic rate limit reached. Try again in a minute.";
    if (e instanceof Anthropic.APIError) return `Anthropic API error ${e.status}: ${e.message}`;
    return (e as Error).message;
  },
};
