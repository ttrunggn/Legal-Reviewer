// Who reads for meaning. The samples have saved AI results (saved.ts). A file that somebody adds is read by
// a live model, as soon as the owner of the site has set a key: OPENAI_API_KEY or ANTHROPIC_API_KEY. With
// both keys, AI_PROVIDER says which one ("openai" or "anthropic"; OpenAI otherwise).
// To add a provider: implement AiProvider in a new file and add it to PROVIDERS.
// When a live model is called, how often and what the review shows meanwhile: see ../reading.ts.
import { createHash } from "node:crypto";
import {
  SYSTEM_PROMPT,
  buildUserPrompt,
  checkReadings,
  postProcessAiIssues,
  renderDocument,
  type RawAiIssue,
  type RawAiReading,
} from "@core/checks/ai-layer";
import type { AiRunInfo, DocModel, Issue, ItemReading } from "@core/types";
import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import type { AiProvider, AiProviderResult } from "./provider";
import { savedAnswer } from "./saved";
import { aiLimits } from "./settings";

const PROVIDERS: Record<string, AiProvider> = { openai: openaiProvider, anthropic: anthropicProvider };

export function aiProvider(): AiProvider {
  const named = PROVIDERS[(process.env.AI_PROVIDER ?? "").toLowerCase()];
  return named ?? Object.values(PROVIDERS).find((p) => p.configured()) ?? openaiProvider;
}
export const aiModel = () => aiProvider().model;
// A model can be called: it takes time and costs money.
export const isAiLive = () => aiProvider().configured();
export const noKey = (): AiRunInfo => ({
  status: "skipped-no-key",
  source: "model",
  message: "No AI key is set on this site yet.",
});

// What makes two readings the same: the text, the instructions and the model. The rule findings are left
// out on purpose, because they are merged again after the reading.
export function readingKey(doc: DocModel): string {
  const p = aiProvider();
  const parts = [p.id, p.model, SYSTEM_PROMPT, ...doc.paragraphs.map((x) => x.text)];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
}

// A document over the limit is not read at all. Reading only its first part would look like a full
// reading that found nothing in the rest.
export function tooLong(doc: DocModel): AiRunInfo | null {
  const { maxChars } = aiLimits();
  const chars = renderDocument(doc).length;
  if (chars <= maxChars) return null;
  const n = (x: number) => x.toLocaleString("en-US");
  return {
    status: "skipped-size",
    source: "model",
    model: aiModel(),
    message: `The document has ${n(chars)} characters, and the AI reads up to ${n(maxChars)}.`,
  };
}

export interface AiReadingOut {
  issues: Issue[];
  info: AiRunInfo;
  raw?: RawAiIssue[];
  readings?: ItemReading[];
  rawReadings?: RawAiReading[];
}
function finish(doc: DocModel, rules: Issue[], out: AiProviderResult & { issues: RawAiIssue[] }, base: Partial<AiRunInfo>): AiReadingOut {
  const { issues, info } = postProcessAiIssues(doc, out.issues, rules);
  const evidence = out.readings && { readings: checkReadings(doc, out.readings), rawReadings: out.readings };
  return { issues, raw: out.issues, ...evidence, info: { ...info, ...base, tokens: out.tokens, partial: out.note } };
}

// One reading by a live model. Never throws: what went wrong is in `info`.
export async function runAiChecks(doc: DocModel, rules: Issue[]): Promise<AiReadingOut> {
  const provider = aiProvider();
  if (!provider.configured()) return { issues: [], info: noKey() };
  const long = tooLong(doc);
  if (long) return { issues: [], info: long };
  const base = { source: "model" as const, model: provider.model };
  try {
    const out = await provider.review(SYSTEM_PROMPT, buildUserPrompt(doc, rules));
    const { issues, model, tokens, note } = out;
    if (!issues) return { issues: [], info: { ...base, status: "error", model, tokens, message: note } };
    return finish(doc, rules, { ...out, issues }, { ...base, model });
  } catch (e) {
    // The whole error stays in the server's log, for the owner of the site.
    console.error(`AI reading by ${provider.label}: ${(e as Error).message}`);
    return { issues: [], info: { ...base, status: "error", message: provider.describeError(e) } };
  }
}

// The saved result of a sample.
export async function savedReading(doc: DocModel, rules: Issue[]): Promise<AiReadingOut> {
  const out = await savedAnswer(doc.name);
  if (!out) return { issues: [], info: { status: "error", source: "file", message: "There is no saved AI result for this sample." } };
  return finish(doc, rules, { ...out, model: "" }, { source: "file" });
}
