"use client";
// Overview: every reviewed document and whether it is ready to digitize (no unresolved S1).
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReviewSummary } from "@core/types";
import { ReadyBadge } from "./components/badges";
import { ConfigNote } from "./components/config-note";

export default function Overview() {
  const [rows, setRows] = useState<ReviewSummary[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/reviews")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setRows(j);
      })
      .catch((e) => setError(e.message));
  }, []);
  const count = (r: ReviewSummary["readiness"]) => rows?.filter((x) => x.readiness === r).length ?? 0;
  return (
    <>
      <h1>Documents under review</h1>
      <p className="lead">
        Each document a fund sends is checked before digitization. Anything missing or unclear goes back to the fund on a checklist. A
        document is <b>ready</b> only when no S1 item is left unresolved; open S2 items mean it can go ahead with conditions.
      </p>
      <ConfigNote />
      {error && <div className="error">{error}</div>}
      <div className="grid cols4" style={{ marginBottom: 18 }}>
        <div className="panel">
          <div className="muted small">Blocked</div>
          <div className="stat" style={{ color: "var(--s1)" }}>
            {count("blocked")}
          </div>
        </div>
        <div className="panel">
          <div className="muted small">Ready with conditions</div>
          <div className="stat" style={{ color: "var(--s2)" }}>
            {count("conditional")}
          </div>
        </div>
        <div className="panel">
          <div className="muted small">Ready to digitize</div>
          <div className="stat" style={{ color: "var(--ok)" }}>
            {count("ready")}
          </div>
        </div>
        <div className="panel">
          <div className="muted small">Items waiting on funds</div>
          <div className="stat">{rows?.reduce((n, r) => n + r.counts.withFund, 0) ?? 0}</div>
        </div>
      </div>
      {rows && rows.length === 0 && (
        <div className="panel">
          No reviews yet. <Link href="/new">Start one</Link> with your own PDF or Word file, or with one of the sample documents.
        </div>
      )}
      {rows && rows.length > 0 && (
        <table className="panel" style={{ padding: 0 }}>
          <thead>
            <tr>
              <th>Document</th>
              <th>Status</th>
              <th>Open S1</th>
              <th>Open S2</th>
              <th>Waiting on fund</th>
              <th>Findings</th>
              <th>Started</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/reviews/${r.id}`}>{r.fileName}</Link>
                  <div className="small muted">{r.docType}</div>
                </td>
                <td>
                  <ReadyBadge r={r.readiness} />
                </td>
                <td>{r.counts.openS1}</td>
                <td>{r.counts.openS2}</td>
                <td>{r.counts.withFund}</td>
                <td>{r.counts.total}</td>
                <td className="small">
                  {new Date(r.createdAt).toLocaleString()}
                  <div className="muted">{r.createdBy}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
