"use client";
// Overview: every reviewed document, grouped by who has to act next, each with one next step.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReviewSummary } from "@core/types";
import { nextStep } from "@core/review/present";
import { BlockerBar, Headline, plural, when } from "./components/badges";
import { AiNote, StorageNote, useConfig } from "./components/config-note";

const groupOf = (r: ReviewSummary) => {
  if (r.readiness === "ready") return r.correctedFile === "waiting" ? "fund" : r.correctedFile === "received" ? "earlier" : "ready";
  return r.counts.undecided > 0 || r.checklist?.status !== "sent" ? "you" : "fund";
};
const GROUPS = [
  ["you", "Needs you"],
  ["fund", "Waiting on the fund"],
  ["ready", "Ready to digitize"],
  ["earlier", "Earlier versions"],
] as const;

export default function Overview() {
  const cfg = useConfig();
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
  const blocked = rows?.filter((r) => r.readiness === "blocked").length ?? 0;
  const withFund = rows?.reduce((n, r) => n + r.counts.withFund, 0) ?? 0;
  return (
    <>
      <div className="row top-line">
        <div className="spacer">
          <h1>
            {!rows
              ? "Documents under review"
              : rows.length === 0
                ? "No documents yet"
                : blocked > 0
                  ? `${plural(blocked, "document")} ${blocked === 1 ? "is" : "are"} blocked`
                  : "Nothing is blocked"}
          </h1>
          <p className="lead">
            Each document a fund sends is checked before it becomes an online form. Anything missing or unclear goes back to the fund on a
            checklist.{withFund > 0 && ` ${plural(withFund, "item")} waiting on funds.`}
          </p>
        </div>
        <Link className="btn primary" href="/new">
          New review
        </Link>
      </div>
      <StorageNote cfg={cfg} />
      {error && <div className="error">{error}</div>}
      {!rows && !error && <p className="muted">Loading…</p>}
      {rows && rows.length === 0 && (
        <div className="panel">
          <Link href="/new">Start a review</Link> with your own PDF or Word file, or with one of the sample documents.
        </div>
      )}
      {rows &&
        GROUPS.map(([key, title]) => {
          const list = rows.filter((r) => groupOf(r) === key);
          if (list.length === 0) return null;
          return (
            <section key={key}>
              <h2>{title}</h2>
              {list.map((r) => (
                <DocumentCard key={r.id} r={r} />
              ))}
            </section>
          );
        })}
      <div style={{ marginTop: 24 }}>
        <AiNote cfg={cfg} />
      </div>
    </>
  );
}

function DocumentCard({ r }: { r: ReviewSummary }) {
  const step = nextStep(r);
  const c = r.counts;
  const facts = [
    c.undecided > 0 ? `${c.total - c.undecided} of ${plural(c.total, "finding")} decided` : `All ${plural(c.total, "finding")} decided`,
    c.openS2 > 0 && (c.openS1 > 0 || r.correctedFile !== "not-needed") && `${plural(c.openS2, "condition")} open`,
    c.withFund > 0 && `${c.withFund} with the fund`,
  ].filter(Boolean);
  return (
    <article className="doc-card">
      <div>
        <h3>
          <Link href={`/reviews/${r.id}`}>{r.title}</Link>
        </h3>
        <div className="small">{r.fileName}</div>
        <div className="small muted">
          Started {when(r.createdAt)} by {r.createdBy}
        </div>
      </div>
      <div>
        <Headline s={r} />
        <BlockerBar s={r} />
        <div className="small muted">{facts.join(" · ")}</div>
      </div>
      <Link className={`btn ${step.label === "Open the record" ? "" : "primary"}`} href={`/reviews/${r.id}#${step.tab}`}>
        {step.label}
      </Link>
    </article>
  );
}
