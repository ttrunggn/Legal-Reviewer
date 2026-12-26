// The AI reading of a document, as part of its review. A reading can take minutes, so the review opens
// with the rule findings and the AI's findings are added when they arrive. The rule that matters here:
// a reading that is still running, failed or never ran must not look like "nothing found". Every state
// below except "ok" says that the document has not been read for meaning, and keeps it from being
// called ready (see readiness in workflow.ts).
//
// Pure functions over a Review, like workflow.ts: the server saves the result and appends the events.
import { sortIssues } from "../checks/util";
import type { AiRunInfo, AuditEvent, Issue, ItemReading, Review } from "../types";

type Change = { review: Review; events: AuditEvent[] };

// A host stops a background job after 15 minutes at most, so a reading older than this is dead.
export const READING_LIMIT_MS = 16 * 60_000;
export const START_LIMIT_MS = 5 * 60_000;

const event = (actor: string, action: string, detail: string): AuditEvent => ({
  id: crypto.randomUUID(),
  at: new Date().toISOString(),
  actor,
  action,
  detail,
});
const change = (input: Review, ai: AiRunInfo, e: AuditEvent, more: Partial<Review> = {}): Change => ({
  review: { ...input, ...more, result: { ...input.result, ...more.result, ai }, audit: [...input.audit, e] },
  events: [e],
});

// AI was asked for, and the document has not been read.
export const isUnread = (ai: AiRunInfo) => ai.status !== "ok" && ai.status !== "not-run";
export const unreadState = (ai: AiRunInfo) => (!isUnread(ai) ? null : ai.status === "running" ? "running" : "not-read");

// A reading that should have ended by now: the server that ran it was stopped, or never started it.
export function isStale(ai: AiRunInfo, now = Date.now()) {
  if (ai.status !== "running") return false;
  const since = Date.parse(ai.startedAt ?? ai.requestedAt ?? "");
  return !(now - since < (ai.startedAt ? READING_LIMIT_MS : START_LIMIT_MS));
}
// Stores call this on every read, so a dead reading shows as failed instead of running for ever.
export function closeStaleReading(r: Review, now = Date.now()): Review {
  const ai = r.result?.ai;
  if (!ai || !isStale(ai, now)) return r;
  const message = ai.startedAt ? "The AI reading stopped before it finished." : "The AI reading did not start.";
  return { ...r, result: { ...r.result, ai: { ...ai, status: "error", message } } };
}

// A run is requested and counted. `key` is the fingerprint of what will be read.
export function beginReading(r: Review, actor: string, key: string, model: string): Change {
  const at = new Date().toISOString();
  const runs = [...(r.aiJob?.runs ?? []), at];
  return change(
    r,
    { status: "running", source: "model", model, requestedAt: at },
    event(actor, "ai-reading-requested", `Asked the AI (${model}) to read the contract.`),
    { aiJob: { key, runs, lastAt: at } },
  );
}

// The run does not go ahead (daily limit, size, same text already being read), so it is not counted.
export function refuseReading(r: Review, ai: AiRunInfo): Change {
  const refusedAt = r.result.ai.status === "running" ? r.result.ai.requestedAt : undefined;
  const runs = (r.aiJob?.runs ?? []).filter((x) => x !== refusedAt);
  return change(r, ai, event("AI", "ai-reading-not-run", `The AI did not read the contract. ${ai.message ?? ""}`.trim()), {
    aiJob: r.aiJob && { ...r.aiJob, runs, lastAt: runs.at(-1) ?? "" },
  });
}

// The background job takes the request. Null when there is nothing to take: a host may start the same
// job twice, and the second one must not call the model again.
export function claimReading(r: Review): Change | null {
  const ai = r.result.ai;
  if (ai.status !== "running" || ai.startedAt) return null;
  const started = { ...ai, startedAt: new Date().toISOString() };
  return { review: { ...r, result: { ...r.result, ai: started } }, events: [] };
}

// The reading ended, well or badly. Decisions people made in the meantime are kept.
export function finishReading(
  r: Review,
  out: { issues: Issue[]; info: AiRunInfo; readings?: ItemReading[] } & Pick<NonNullable<Review["aiJob"]>, "raw" | "rawReadings">,
  key = r.aiJob?.key,
): Change {
  const { requestedAt, startedAt } = r.result.ai;
  const ai: AiRunInfo = { ...out.info, requestedAt, startedAt, finishedAt: new Date().toISOString() };
  const known = new Set(r.result.issues.map((i) => i.id));
  const added = out.issues.filter((i) => !known.has(i.id));
  const who = `AI (${ai.model ?? "unknown model"})`;
  const used = ai.tokens ? ` Tokens used: ${ai.tokens.input} in, ${ai.tokens.output} out.` : "";
  const e =
    ai.status !== "ok"
      ? event(who, "ai-reading-failed", `The AI did not read the contract. ${ai.message ?? ""}`.trim())
      : ai.reusedFrom
        ? event(who, "ai-reading-reused", `Added ${added.length} problem(s) from an earlier reading of the same text. No new reading.`)
        : event(
            who,
            "ai-reading-finished",
            `Read the contract. Added ${added.length} problem(s), ${ai.needsReview ?? 0} of them with quoted words that are not in the contract.${ai.partial ? ` ${ai.partial}` : ""}${used}`,
          );
  const job = r.aiJob ?? (key ? { key, runs: [], lastAt: "" } : undefined);
  return change(r, ai, e, {
    result: { ...r.result, issues: sortIssues([...r.result.issues, ...added]), ...(out.readings ? { readings: out.readings } : {}) },
    aiJob: job && { ...job, key: key ?? job.key, ...(out.raw ? { raw: out.raw, rawReadings: out.rawReadings } : {}) },
  });
}
