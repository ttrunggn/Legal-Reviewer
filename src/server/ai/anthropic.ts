// Anthropic (Claude) provider. Select it with AI_PROVIDER=anthropic.
// Env: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (default below), ANTHROPIC_EFFORT (low|medium|high).
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiOutputSchema } from "@core/checks/ai-layer";
import { CUT_OFF, outOfTime, whatCameThrough, type AiProvider } from "./provider";
import { MAX_ANSWER_TOKENS, aiTimeoutMs, ownAddress, ownKey } from "./settings";

export const ANTHROPIC_DEFAULT_MODEL = "claude-opus-5-5";

export const anthropicProvider: AiProvider = {
  id: "anthropic",
  label: "Anthropic",
  get model() {
    return process.env.ANTHROPIC_MODEL || ANTHROPIC_DEFAULT_MODEL;
  },
  configured: () => !!ownKey("ANTHROPIC"),
  async review(system, user) {
    const client = new Anthropic({
      apiKey: ownKey("ANTHROPIC"),
      baseURL: ownAddress("ANTHROPIC") ?? "https://api.anthropic.com", // never the address that Netlify fills in
      timeout: aiTimeoutMs(),
    });
    // Streamed, because a long contract can take minutes and an idle connection would be dropped.
    const time = AbortSignal.timeout(aiTimeoutMs());
    const stream = client.beta.messages.stream(
      {
        model: this.model,
        max_tokens: MAX_ANSWER_TOKENS,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default", // if the model declines, the API retries on a fallback model
        output_config: {
          effort: (process.env.ANTHROPIC_EFFORT as "low" | "medium" | "high" | undefined) || "high",
          format: betaZodOutputFormat(AiOutputSchema),
        },
        system,
        messages: [{ role: "user", content: user }],
      },
      { signal: time },
    );
    let text = "";
    stream.on("text", (part) => void (text += part));
    let response;
    try {
      response = await stream.finalMessage();
    } catch (e) {
      if (time.aborted) return { issues: null, model: this.model, note: outOfTime(), ...whatCameThrough(text) };
      // The SDK also reads the answer as it arrives, and gives up on one that was cut off.
      const partial = e instanceof Anthropic.APIError ? null : whatCameThrough(text);
      if (partial) return { ...partial, model: this.model };
      throw e;
    }
    const { usage, model } = response;
    const input = usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    const tokens = { input, output: usage.output_tokens };
    const unread = (note: string) => ({ issues: null, model, tokens, note });
    if (response.stop_reason === "refusal") return unread("The AI declined to read this document.");
    if (response.stop_reason === "max_tokens") return { ...unread(CUT_OFF), ...whatCameThrough(text) };
    const parsed = response.parsed_output;
    return parsed ? { ...parsed, model, tokens } : unread("The AI's answer could not be read.");
  },
  describeError(e) {
    if (e instanceof Anthropic.APIError) {
      const { status } = e;
      const said = (e.error as { error?: { message?: string } } | undefined)?.error?.message ?? "";
      if (status === 401) return "Anthropic did not accept the key that is set on this site.";
      if (status === 404) return `The Anthropic account behind this site cannot use the model ${this.model}.`;
      if (/credit balance/i.test(said)) return "The Anthropic account behind this site has no credit left.";
      if (status === 403) return "Anthropic does not allow this request from the account behind this site.";
      if (status === 429) return "Anthropic is getting too many requests at the moment. Try again in a few minutes.";
      if (e instanceof Anthropic.APIConnectionError) return "Anthropic could not be reached.";
      return `Anthropic answered with an error (${status ?? "no details"}).`;
    }
    if (e instanceof AnthropicError) return "The AI's answer could not be read, so it was not used.";
    return "The AI reading stopped with an error.";
  },
};
