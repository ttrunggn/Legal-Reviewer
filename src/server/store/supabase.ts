// Supabase store. Uses the service role key on the server only (never sent to the browser).
// Tables are created by supabase/schema.sql. Audit events go to their own append-only table.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AuditEvent, Review } from "@core/types";
import type { ReviewStore } from ".";
import { migrateReview } from "@core/review/migrate";

export class SupabaseStore implements ReviewStore {
  kind = "supabase" as const;
  durable = true;
  private db: SupabaseClient;
  constructor(url: string, key: string) {
    this.db = createClient(url, key, { auth: { persistSession: false } });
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
    const { error } = await this.db
      .from("reviews")
      .update({ data: { ...rest, audit: [] }, updated_at: new Date().toISOString() })
      .eq("id", review.id);
    if (error) throw new Error(`Supabase: ${error.message}`);
    await this.appendAudit(review.id, events);
  }
}
