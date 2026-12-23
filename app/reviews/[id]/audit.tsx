"use client";
// Who did what, and when. Stored append-only (in Supabase a database trigger blocks edits and deletes).
import type { Review } from "@core/types";
import { when } from "../../components/badges";

export function AuditTrail({ review }: { review: Review }) {
  return (
    <section className="sheet">
      <h2>Audit trail</h2>
      <p className="muted">Who did what, and when. Newest first.</p>
      <ul className="audit">
        {[...review.audit].reverse().map((e) => (
          <li key={e.id}>
            <span className="small muted">{when(e.at)}</span>
            <div>
              <b>{e.actor}</b> <code>{e.action}</code>
              <div>{e.detail}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
