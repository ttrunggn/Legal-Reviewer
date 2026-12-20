"use client";
// Who did what, and when. Stored append-only (in Supabase a database trigger blocks edits and deletes).
import type { Review } from "@core/types";

export function AuditTrail({ review }: { review: Review }) {
  return (
    <table className="panel" style={{ padding: 0 }}>
      <thead>
        <tr>
          <th style={{ width: 190 }}>When</th>
          <th style={{ width: 140 }}>Who</th>
          <th style={{ width: 150 }}>Action</th>
          <th>Detail</th>
        </tr>
      </thead>
      <tbody>
        {[...review.audit].reverse().map((e) => (
          <tr key={e.id}>
            <td className="small">{new Date(e.at).toLocaleString()}</td>
            <td>{e.actor}</td>
            <td className="small">{e.action}</td>
            <td className="small">{e.detail}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
