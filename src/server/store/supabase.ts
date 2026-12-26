// Supabase store. Uses the service role key on the server only (never sent to the browser).
// Tables are created by supabase/schema.sql. Audit events go to their own append-only table.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AiJob, AiRunInfo, AuditEvent, Review } from "@core/types";
import { isStale } from "@core/review/ai-reading";
import { ConflictError, type AiReadingFilter, type AiReadingRow, type ReviewStore } from ".";
import { migrateReview } from "@core/review/migrate";

export class SupabaseStore implements ReviewStore {
  kind = "supabase" as const;
  durable = true;
  private db: SupabaseClient;
  constructor(url: string, key: string, fetcher?: typeof fetch) {
    this.db = createClient(url, key, { auth: { persistSession: false }, ...(fetcher ? { global: { fetch: fetcher } } : {}) });
  }
  private async withAudit(review: Review): Promise<Review> {
    const { data, error } = await this.db.from("audit_events").select("*").eq("review_id", review.id).order("at", { ascending: true });
    if (error) throw new Error(`Supabase: ${error.message}`);
    review.audit = (data ?? []).map((r) => ({
      id: r.id,
      at: r.at,
      actor: r.actor,
      action: r.action,
      issueId: r.issue_id ?? undefined,
      checklistId: r.checklist_id ?? undefined,
      detail: r.detail,
    }));
    return review;
  }
  async list() {
    const { data, error } = await this.db.from("reviews").select("data").order("created_at", { ascending: false });
    if (error) throw new Error(`Supabase: ${error.message}`);
    return (data ?? []).map((r) => migrateReview(r.data as Review));
  }
  async get(id: string) {
    const { data, error } = await this.db.from("reviews").select("data").eq("id", id).maybeSingle();
    if (error) throw new Error(`Supabase: ${error.message}`);
    return data ? this.withAudit(migrateReview(data.data as Review)) : null;
  }
  private async appendAudit(reviewId: string, events: AuditEvent[]) {
    if (events.length === 0) return;
    const rows = events.map((e) => ({
      id: e.id,
      review_id: reviewId,
      at: e.at,
      actor: e.actor,
      action: e.action,
      issue_id: e.issueId ?? null,
      checklist_id: e.checklistId ?? null,
      detail: e.detail,
    }));
    const { error } = await this.db.from("audit_events").insert(rows);
    if (error) throw new Error(`Supabase: ${error.message}`);
  }
  async create(review: Review) {
    const { audit, ...rest } = review;
    const { error } = await this.db
      .from("reviews")
      .insert({ id: review.id, created_at: review.createdAt, file_name: review.fileName, data: { ...rest, audit: [] } });
    if (error) throw new Error(`Supabase: ${error.message}`);
    await this.appendAudit(review.id, audit);
  }
  async update(review: Review, events: AuditEvent[]) {
    const { audit: _audit, ...rest } = review;
    // Only when the saved review still has the `rev` this change was made from. Reviews saved before
    // `rev` existed have none.
    const change = this.db
      .from("reviews")
      .update({ data: { ...rest, rev: (review.rev ?? 0) + 1, audit: [] }, updated_at: new Date().toISOString() })
      .eq("id", review.id);
    const same = review.rev === undefined ? change.is("data->>rev", null) : change.eq("data->>rev", String(review.rev));
    const { data, error } = await same.select("id");
    if (error) throw new Error(`Supabase: ${error.message}`);
    if (!data?.length) throw new ConflictError();
    await this.appendAudit(review.id, events);
  }
  async aiReadings(filter: AiReadingFilter): Promise<AiReadingRow[]> {
    const query = this.db.from("reviews").select("id, ai:data->result->ai, job:data->aiJob").not("data->aiJob", "is", null);
    const { data, error } = await ("id" in filter
      ? query.eq("id", filter.id)
      : "key" in filter
        ? query.eq("data->aiJob->>key", filter.key).order("created_at", { ascending: false })
        : query.gte("data->aiJob->>lastAt", filter.since));
    if (error) throw new Error(`Supabase: ${error.message}`);
    return ((data ?? []) as unknown as { id: string; ai: AiRunInfo; job: AiJob }[]).map((r) => ({
      ...r,
      ai: isStale(r.ai) ? { ...r.ai, status: "error" } : r.ai,
    }));
  }
}
