"use client";
// The contracts in the app, grouped by who has to act next, each with one next step.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReviewSummary } from "@core/types";
import { nextStep } from "@core/review/present";
import { Headline, plural, when } from "./components/badges";
import { StorageNote, useConfig } from "./components/config-note";

const groupOf = (r: ReviewSummary) => {
  if (r.correctedFile === "received") return "earlier";
  if (r.gate.length === 0) return "ready";
  return nextStep(r).waits ? "fund" : "you";
};
const GROUPS = [
  ["you", "Your team's turn"],
  ["fund", "Waiting for the fund"],
  ["ready", "The form can be built"],
  ["earlier", "Earlier versions"],
] as const;

export function Contracts() {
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
  return (
    <section className="contracts">
      <h2>Contracts{rows && rows.length > 0 && ` (${rows.length})`}</h2>
      <StorageNote cfg={cfg} />
      {error && <div className="error">{error}</div>}
      {!rows && !error && <p className="muted">Loading…</p>}
      {rows && rows.length === 0 && (
        <p>
          None yet. <Link href="/new">Add a contract</Link>, or open one of the samples there.
        </p>
      )}
      {rows &&
        GROUPS.map(([key, title]) => {
          const list = rows.filter((r) => groupOf(r) === key);
          if (list.length === 0) return null;
          return (
            <section key={key}>
              <h3>{title}</h3>
              {list.map((r) => (
                <DocumentCard key={r.id} r={r} />
              ))}
            </section>
          );
        })}
    </section>
  );
}

function DocumentCard({ r }: { r: ReviewSummary }) {
  const step = nextStep(r);
  const c = r.counts;
  const facts = [
    `${r.sections.signed} of ${plural(r.sections.total, "section")} signed`,
    c.total === 0
      ? `${r.aiUnread || r.aiLeftOut ? "The rules" : "The app"} found no problem${r.aiUnread === "running" ? " so far" : ""}`
      : c.undecided > 0
        ? `${c.total - c.undecided} of ${plural(c.total, "problem")} decided`
        : `All ${plural(c.total, "problem")} decided`,
    c.withFund > 0 && `${c.withFund} with the fund`,
    r.readiness !== "unread" && r.aiUnread && (r.aiUnread === "running" ? "the AI is still reading" : "not read by the AI"),
    r.aiLeftOut && "not read by the AI",
  ].filter(Boolean);
  return (
    <article className="doc-card">
      <div>
        <h3>
          <Link href={`/reviews/${r.id}`}>{r.title}</Link>
        </h3>
        <div className="small">{r.fileName}</div>
        <div className="small muted">
          Added {when(r.createdAt)} by {r.createdBy}
        </div>
      </div>
      <div>
        <Headline s={r} />
        <div className="small muted">{facts.join(" · ")}</div>
      </div>
      <Link
        className={`btn ${step.label.startsWith("See") ? "" : "primary"}`}
        href={`/reviews/${r.id}${step.tab === "main" ? "" : `#${step.tab}`}`}
      >
        {step.label}
      </Link>
    </article>
  );
}
