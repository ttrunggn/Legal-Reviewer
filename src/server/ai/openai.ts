// OpenAI provider (default). Uses the Responses API with a strict JSON schema.
// Env: OPENAI_API_KEY (required), OPENAI_MODEL (default below). OPENAI_BASE_URL points it at any
// OpenAI-compatible server, for example a model run in-house.
import OpenAI, { OpenAIError } from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { AiOutputSchema } from "@core/checks/ai-layer";
import { CUT_OFF, outOfTime, whatCameThrough, type AiProvider } from "./provider";
import { MAX_ANSWER_TOKENS, aiTimeoutMs, ownAddress, ownKey } from "./settings";

export const OPENAI_DEFAULT_MODEL = "gpt-6.2-sol"; // US$2 for a million tokens in, US$10 out (December 2026)

export const openaiProvider: AiProvider = {
  id: "openai",
  label: "OpenAI",
  get model() {
    return process.env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL;
  },
  configured: () => !!ownKey("OPENAI"),
  async review(system, user) {
    const client = new OpenAI({
      apiKey: ownKey("OPENAI"),
      baseURL: ownAddress("OPENAI") ?? "https://api.openai.com/v1", // never the address that Netlify fills in
      timeout: aiTimeoutMs(),
    });
    // Streamed, because a long contract can take minutes and an idle connection would be dropped.
    const time = AbortSignal.timeout(aiTimeoutMs());
    const stream = client.responses.stream(
      {
        model: this.model,
        instructions: system,
        input: user,
        max_output_tokens: MAX_ANSWER_TOKENS,
        store: false, // OpenAI is asked not to keep the text for later requests
        text: { format: zodTextFormat(AiOutputSchema, "review_issues") },
      },
      { signal: time },
    );
    let text = "";
    stream.on("response.output_text.delta", (e) => void (text += e.delta));
    let response;
    try {
      response = await stream.finalResponse();
    } catch (e) {
      if (!time.aborted) throw e;
      return { issues: null, model: this.model, note: outOfTime(), ...whatCameThrough(text) };
    }
    const model = response.model || this.model;
    const tokens = response.usage && { input: response.usage.input_tokens, output: response.usage.output_tokens };
    if (response.status === "incomplete") return { issues: null, model, tokens, note: CUT_OFF, ...whatCameThrough(text) };
    if (response.error) throw new OpenAI.APIError(undefined, response.error, response.error.message, undefined);
    const parsed = response.output_parsed;
    return parsed
      ? { ...parsed, model, tokens }
      : { issues: null, model, tokens, note: "The AI's answer could not be read. It may have declined to read this document." };
  },
  describeError(e) {
    if (e instanceof OpenAI.APIError) {
      const { status, code, type } = e;
      if (status === 401) return "OpenAI did not accept the key that is set on this site.";
      if (code === "model_not_found" || status === 404) return `The OpenAI account behind this site cannot use the model ${this.model}.`;
      if (status === 403) return "OpenAI does not allow this request from the account behind this site.";
      if (/spend_limit|usage_limit/.test(code ?? "")) return "The spending limit of the OpenAI account behind this site has been reached.";
      if (code === "credit_balance_exhausted" || [code, type].includes("insufficient_quota"))
        return "The OpenAI account behind this site has no credit left.";
      if (status === 429) return "OpenAI is getting too many requests at the moment. Try again in a few minutes.";
      if (e instanceof OpenAI.APIConnectionError) return "OpenAI could not be reached.";
      return `OpenAI answered with an error (${[status, code].filter(Boolean).join(", ") || "no details"}).`;
    }
    if (e instanceof OpenAIError) return "The AI's answer could not be read, so it was not used.";
    return "The AI reading stopped with an error.";
  },
};
