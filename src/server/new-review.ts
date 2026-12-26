// Saves a new review of one document: the rule findings at once, and the AI reading if it was asked for.
import { newReview } from "@core/review/migrate";
import { followUp } from "@core/review/next-version";
import { previousVersion } from "@core/review/versions";
import type { SourceFormat } from "@core/parse/extract";
import type { Review } from "@core/types";
import { analyze } from "./analyze";
import { requestReading, type Launch } from "./reading";
import type { ReviewStore } from "./store";

const MIN_CHARS = 100;

export async function createReview(
  store: ReviewStore,
  doc: { buffer: Buffer; name: string; format: SourceFormat },
  // ai: "saved" = the saved result of a sample; "live" = a model reads it, in the background because that
  // takes minutes; false = somebody chose to leave the AI out.
  // answers: the earlier version whose questions the fund answered by link, when this is the corrected file.
  opts: { actor: string; ai: "saved" | "live" | false; launch: Launch; answers?: Review },
): Promise<Review> {
  const result = await analyze(doc.buffer, doc.name, doc.format, { ai: opts.ai === "saved" && "saved" });
  // Next to nothing to read would look like a contract without problems.
  if (result.doc.paragraphs.reduce((n, p) => n + p.text.length, 0) < MIN_CHARS)
    throw new Error("there is almost no text in it. A scanned PDF has to be turned into text first.");
  if (!opts.ai) result.ai.message = `${opts.actor} left the AI out for this file.`;
  const byAi = result.issues.filter((i) => i.layer === "ai").length;
  const ai = {
    saved: ` The AI added ${byAi}.`,
    live: " The AI reads it next.",
    no: ` ${result.ai.message}`,
  }[opts.ai || "no"];
  let review = newReview(
    result,
    doc.name,
    opts.actor,
    `Added ${doc.name}. The rules found ${result.issues.length - byAi} possible problem(s).${ai}`,
  );
  const before = opts.answers ?? previousVersion(review, await store.list());
  if (before) review = followUp(before, review);
  await store.create(review);
  return (opts.ai === "live" && (await requestReading(store, review.id, opts.actor, opts.launch))) || review;
}
