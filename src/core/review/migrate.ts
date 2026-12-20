// Saved reviews carry a schemaVersion. When the shape of a review changes, bump
// CURRENT_SCHEMA_VERSION and add a step below that upgrades the older shape, so reviews saved
// by an earlier version of the app still open. Stores call migrateReview on every read.
import type { Review } from "../types";

export const CURRENT_SCHEMA_VERSION = 2;

type AnyReview = Omit<Review, "schemaVersion"> & { schemaVersion?: number; queries?: unknown };

export function migrateReview(input: AnyReview): Review {
  const r = { ...input } as AnyReview;
  const version = r.schemaVersion ?? 1;
  if (version < 2) {
    // v1 (Dec 18 prototype) sent questions to counsel ("queries") instead of fund checklists, and
    // had no investor paths. Old counsel queries are kept as read-only data, not converted.
    r.checklists = r.checklists ?? [];
    r.result = { ...r.result, paths: r.result.paths ?? [] };
  }
  r.schemaVersion = CURRENT_SCHEMA_VERSION;
  return r as Review;
}

// A new review for an analysed document, with its first audit event.
export function newReview(result: Review["result"], fileName: string, actor: string, detail: string): Review {
  const at = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: result.doc.id,
    createdAt: at,
    createdBy: actor,
    fileName,
    result,
    decisions: {},
    checklists: [],
    audit: [{ id: crypto.randomUUID(), at, actor, action: "review-created", detail }],
  };
}
