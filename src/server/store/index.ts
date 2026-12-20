// Where reviews are kept. Two interchangeable stores behind one interface:
// - Supabase (Postgres) when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set: the real store.
// - A JSON file otherwise, so the app runs on a laptop with no setup. On a serverless host the
//   file lives in /tmp and is lost when the server restarts, so the UI shows a warning.
import type { AuditEvent, Review } from "@core/types";
import { FileStore } from "./file";
import { SupabaseStore } from "./supabase";

export interface ReviewStore {
  kind: "supabase" | "file";
  durable: boolean;
  list(): Promise<Review[]>;
  get(id: string): Promise<Review | null>;
  create(review: Review): Promise<void>;
  // Saves the new state and appends the new audit events (never rewrites old ones).
  update(review: Review, events: AuditEvent[]): Promise<void>;
}

let store: ReviewStore | null = null;

export function getStore(): ReviewStore {
  if (store) return store;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  store = url && key ? new SupabaseStore(url, key) : new FileStore();
  return store;
}
