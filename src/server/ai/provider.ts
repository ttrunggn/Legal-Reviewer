// An AI provider takes the system prompt and the user prompt and returns the model's proposed
// issues in the shape of AiOutputSchema. Everything else (prompt, safeguards, merging with rule
// findings) is shared and lives in src/core/checks/ai-layer.ts.
import { AiOutputSchema, type RawAiIssue, type RawAiReading } from "@core/checks/ai-layer";
import { aiTimeoutMs } from "./settings";

export interface AiProviderResult {
  issues: RawAiIssue[] | null; // null when the reply could not be read or the model declined
  readings?: RawAiReading[]; // what it read for each item, also where it finds nothing wrong
  model: string; // the model that answered
  note?: string; // why issues is null, or what is missing from the answer
  tokens?: { input: number; output: number };
}

export interface AiProvider {
  id: "openai" | "anthropic";
  label: string; // the company the text goes to
  model: string;
  configured(): boolean; // the owner of the site has set a key
  review(system: string, user: string): Promise<AiProviderResult>;
  // What went wrong, for the page: plain words, and never the provider's own text, which can name the account.
  describeError(e: unknown): string;
}

export const CUT_OFF = "The AI's answer was cut off before the end, so it was not used.";
export const outOfTime = () => `The AI did not finish within ${Math.round(aiTimeoutMs() / 60_000)} minutes.`;

// The answer lists the problems first and the evidence after them. When it stops too early inside the
// evidence, the list of problems is whole: it is kept, with the evidence that came through.
export function whatCameThrough(text: string): Pick<AiProviderResult, "issues" | "readings" | "note"> | null {
  const start = text.indexOf('"readings"'); // inside a quoted sentence the quote marks are escaped
  if (start < 0) return null;
  const last = [...text.slice(start).matchAll(/\}\s*,\s*\{\s*"item"/g)].at(-1);
  const whole = last ? `${text.slice(0, start + last.index)}}]}` : `${text.slice(0, start)}"readings":[]}`;
  try {
    const answer = AiOutputSchema.parse(JSON.parse(whole));
    return { ...answer, note: "The AI's answer stopped early: its list of problems is complete, its evidence is not." };
  } catch {
    return null;
  }
}
