// Limits and keys of the AI layer. Anyone with the link can start a review, so the limits protect the
// owner's spending: a number of readings a day over the whole app, and a document length.
const num = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value?.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
};

export const aiLimits = () => ({
  dailyRuns: num(process.env.AI_DAILY_RUNS, 3),
  maxChars: num(process.env.AI_MAX_CHARS, 250_000), // about 100 pages
});

// A reading must end before the host stops the background job (15 minutes on Netlify).
export const aiTimeoutMs = () => num(process.env.AI_TIMEOUT_MS, 13 * 60_000);
// The longest answer, the model's reasoning included. Together with the daily limit it caps what a day can cost.
export const MAX_ANSWER_TOKENS = 64_000;

// When a site has no key of its own, Netlify fills in OPENAI_API_KEY, ANTHROPIC_API_KEY and the matching
// addresses by itself, and each call is then paid from the hosting credits that keep the site online.
// The app never uses those: only a key the owner has set counts.
const isNetlifyAddress = (url?: string) => !!url && (/\/\.netlify\//.test(url) || url === process.env.NETLIFY_AI_GATEWAY_URL);

type Provider = "OPENAI" | "ANTHROPIC";
export function ownKey(name: Provider): string | undefined {
  const key = process.env[`${name}_API_KEY`]?.trim();
  const filledIn = process.env.NETLIFY_AI_GATEWAY_KEY
    ? key === process.env.NETLIFY_AI_GATEWAY_KEY
    : isNetlifyAddress(process.env[`${name}_BASE_URL`]);
  return key && !filledIn ? key : undefined;
}
// The address to call when the owner has set one (a model run in-house, for example). Null = the
// provider's own address.
export function ownAddress(name: Provider): string | null {
  const url = process.env[`${name}_BASE_URL`]?.trim();
  return url && !isNetlifyAddress(url) ? url : null;
}
export const onNetlify = () => !!process.env.SITE_ID || "Netlify" in globalThis;
const onServerless = () => onNetlify() || !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
// Serverless hosts refuse a larger request before the app sees it (about 4.5 MB for a file).
export const maxUploadMb = () => (onServerless() ? 4 : 15);
