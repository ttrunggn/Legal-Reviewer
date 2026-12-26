// The AI reading of a saved review with a live model: when a run is allowed, where it runs, and how its
// result gets back into the review.
//
// A reading takes minutes and a web request on Netlify is stopped after 60 seconds, so the review is
// saved with its rule findings first and the reading runs as a background job (up to 15 minutes there):
//   requestReading  counts the run, checks the limits, starts the job        (in the web request)
//   runReading      calls the model and adds its findings to the review      (in the background job)
// Reviews are saved with a check that nobody changed them in between, so a decision made while the AI
// is reading is never overwritten (see changeReview).
import { checkReadings, postProcessAiIssues } from "@core/checks/ai-layer";
import { beginReading, claimReading, finishReading, isStale, refuseReading } from "@core/review/ai-reading";
import type { AuditEvent, Review } from "@core/types";
import { aiModel, isAiLive, noKey, readingKey, runAiChecks, tooLong } from "./ai";
import { aiLimits, onNetlify } from "./ai/settings";
import { ConflictError, type AiReadingRow, type ReviewStore } from "./store";

type Change = { review: Review; events: AuditEvent[] };
export type Launch = (id: string) => Promise<void>;

// Reads a review, changes it and saves it. If someone else saved in between, starts again from their
// version. `fn` returns null when there is nothing to change.
export async function changeReview(store: ReviewStore, id: string, fn: (r: Review) => Change | null): Promise<Review | null> {
  for (let attempt = 1; ; attempt++) {
    const current = await store.get(id);
    const next = current && fn(current);
    if (!next) return null;
    try {
      await store.update(next.review, next.events);
      return next.review;
    } catch (e) {
      if (!(e instanceof ConflictError) || attempt >= 6) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}

const today = () => `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
export async function readingsToday(store: ReviewStore): Promise<number> {
  const day = today();
  return (await store.aiReadings({ since: day })).flatMap((r) => r.job.runs).filter((at) => at >= day).length;
}

const finished = (r: AiReadingRow) => r.ai.status === "ok" && !!r.job.raw;
// An earlier reading of the same text by the same model with the same instructions.
export async function earlierReading(store: ReviewStore, key: string): Promise<AiReadingRow | null> {
  return (await store.aiReadings({ key })).find(finished) ?? null;
}
export function reuse(r: Review, from: AiReadingRow) {
  const rules = r.result.issues.filter((i) => i.layer === "rule");
  const { issues, info } = postProcessAiIssues(r.result.doc, from.job.raw!, rules);
  const readAt = from.ai.reusedFrom?.readAt ?? from.ai.finishedAt ?? "";
  const reviewId = from.ai.reusedFrom?.reviewId ?? from.id;
  const { raw, rawReadings } = from.job;
  const evidence = rawReadings && { readings: checkReadings(r.result.doc, rawReadings), rawReadings };
  return {
    issues,
    raw,
    ...evidence,
    info: { ...info, partial: from.ai.partial, source: "model" as const, model: from.ai.model, reusedFrom: { reviewId, readAt } },
  };
}

// Asks for an AI reading of a saved review. Costs nothing when the same text was read before.
export async function requestReading(store: ReviewStore, id: string, actor: string, launch: Launch): Promise<Review | null> {
  const review = await store.get(id);
  if (!review || review.result.ai.status === "ok" || review.result.ai.status === "running") return review;
  if (!isAiLive()) return changeReview(store, id, (r) => refuseReading(r, noKey()));
  const key = readingKey(review.result.doc);

  const long = tooLong(review.result.doc);
  if (long) return changeReview(store, id, (r) => refuseReading(r, long));

  const earlier = await earlierReading(store, key);
  if (earlier) return changeReview(store, id, (r) => finishReading(r, reuse(r, earlier), key));

  // Count the run first and look at the total afterwards: of several requests at the same moment, the
  // last one to be saved sees all the others, so together they can never go over the limit.
  const begun = await changeReview(store, id, (r) => (r.result.ai.status === "running" ? null : beginReading(r, actor, key, aiModel())));
  if (!begun) return store.get(id);
  const mine = begun.aiJob!.lastAt;

  const same = (await store.aiReadings({ key })).find(
    (r) => r.id !== id && r.ai.status === "running" && !isStale(r.ai) && (r.job.lastAt < mine || (r.job.lastAt === mine && r.id < id)),
  );
  if (same)
    return changeReview(store, id, (r) =>
      refuseReading(r, {
        status: "skipped-same",
        source: "model",
        model: aiModel(),
        sameAs: same.id,
        message: "The AI is reading the same text in another contract right now. When it has finished, that reading can be used here.",
      }),
    );

  const { dailyRuns } = aiLimits();
  if ((await readingsToday(store)) > dailyRuns)
    return changeReview(store, id, (r) =>
      refuseReading(r, {
        status: "skipped-limit",
        source: "model",
        model: aiModel(),
        message: `Today's ${dailyRuns} AI readings are used up. The count starts again at 00:00 UTC.`,
      }),
    );

  try {
    await launch(id);
  } catch {
    const info = { status: "error" as const, source: "model" as const, model: aiModel(), message: "The AI reading could not be started." };
    return changeReview(store, id, (r) => finishReading(r, { issues: [], info }));
  }
  return begun;
}

// The background job. It never throws: a host that sees an error would run it again.
export async function runReading(store: ReviewStore, id: string): Promise<void> {
  try {
    const review = await changeReview(store, id, claimReading);
    if (!review) return;
    const rules = review.result.issues.filter((i) => i.layer === "rule");
    const out = await runAiChecks(review.result.doc, rules);
    await changeReview(store, id, (r) => finishReading(r, out));
  } catch (e) {
    // The review still says "running"; it turns into "stopped before it finished" by itself.
    console.error(`AI reading of ${id} could not be saved: ${(e as Error).message}`);
  }
}

export const BACKGROUND_FUNCTION = "ai-reading-background"; // netlify/functions/ai-reading-background.mts

// Starts the job where the app is hosted. `after` keeps working once the answer has been sent: without a
// time limit on an ordinary server, up to the route's maxDuration on Vercel.
export function launchReading(store: ReviewStore, after: (job: () => Promise<void>) => void): Launch {
  return async (id) => {
    if (!onNetlify()) return after(() => runReading(store, id));
    const res = await fetch(new URL(`/.netlify/functions/${BACKGROUND_FUNCTION}`, process.env.URL), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 202) throw new Error(`The background job answered ${res.status}.`);
  };
}
