"use client";
// One contract: first where it is, the one thing to do now, and all of its text with the notes beside it
// (main.tsx). Behind it: its sections to read and sign, the questions for the fund, the paths and the history.
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import type { Readiness, Review, ReviewSummary } from "@core/types";
import type { PrecedentMatch } from "@core/learning/precedents";
import type { ReviewAction } from "@core/review/workflow";
import type { ReviewTab } from "@core/review/present";
import { needName } from "../../components/ask-name";
import { Headline, plural, when } from "../../components/badges";
import { AiReading } from "./ai-reading";
import { Checklists } from "./checklists";
import { InvestorPaths } from "./paths";
import { Main } from "./main";
import { AuditTrail } from "./audit";
import { PACKAGE, Sections } from "./sections";

export interface Loaded {
  review: Review;
  readiness: Readiness;
  summary: ReviewSummary;
  precedents?: Record<string, PrecedentMatch[]>;
}
// Sends one decision to the server. Returns the changed review, or null when it was refused (the
// reason is then shown on the page).
export type Act = (action: ReviewAction) => Promise<Review | null>;

type Tab = Exclude<ReviewTab, "package">; // the package is the last row of "Read and sign"
const TABS: [Tab, string][] = [
  ["sections", "Read and sign"],
  ["checklist", "Questions for the fund"],
  ["paths", "Investor paths"],
  ["audit", "History"],
];
// The open tab is kept in the address (#checklist), so a link or a reload comes back to it.
const address = () => (typeof window === "undefined" ? "" : window.location.hash.slice(1));
const tabFromAddress = (): Tab | "main" => (address() === PACKAGE ? "sections" : (TABS.find(([k]) => k === address())?.[0] ?? "main"));

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Loaded | null>(null);
  const [tab, setTabState] = useState<Tab | "main">(tabFromAddress);
  const [note, setNote] = useState<string | null>(null); // the problem whose note opens with the contract
  const [section, setSection] = useState<string | null>(() => (address() === PACKAGE ? PACKAGE : null));
  const [error, setError] = useState("");

  const setTab = (t: ReviewTab | "main", issueId: string | null = null) => {
    setError("");
    setNote(issueId);
    setTabState(t === PACKAGE ? "sections" : t);
    if (t === PACKAGE) setSection(PACKAGE);
    window.history.replaceState(window.history.state, "", t !== "main" ? `#${t}` : window.location.pathname);
  };

  useEffect(() => {
    fetch(`/api/reviews/${id}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const act: Act = useCallback(
    async (action) => {
      setError("");
      const actor = await needName();
      if (actor === null) return null;
      const r = await fetch(`/api/reviews/${id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actor, action }),
      }).catch(() => null);
      const j = await r?.json().catch(() => null);
      if (!r?.ok || !j) {
        setError(j?.error ?? "This was not saved. Check your connection and try again.");
        return null;
      }
      setData(j);
      return j.review as Review;
    },
    [id],
  );
  const clearError = useCallback(() => setError(""), []);

  // A click anywhere else closes an open details box.
  useEffect(() => {
    const onClick = (e: MouseEvent) =>
      document.querySelectorAll<HTMLDetailsElement>(".pop[open]").forEach((d) => {
        if (!d.contains(e.target as Node)) d.open = false;
      });
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  if (error && !data) return <div className="error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  const { review, summary } = data;

  return (
    <div className="wb">
      <div className="wb-head">
        <div className="row">
          <h1 title={summary.title}>{summary.title}</h1>
          <span className="muted small file">{review.fileName}</span>
          <span className="spacer" />
          {review.result.doc.warnings.length > 0 && (
            <details className="pop">
              <summary>{plural(review.result.doc.warnings.length, "note")} on reading the file</summary>
              <div>
                {review.result.doc.warnings.map((w, n) => (
                  <p key={n}>{w}</p>
                ))}
              </div>
            </details>
          )}
          <AboutPop review={review} />
        </div>
        {tab !== "main" && (
          <div className="wb-nav">
            <button className="link" onClick={() => setTab("main")}>
              ‹ Back
            </button>
            <div className="tabs" role="tablist">
              {TABS.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                  <b>{label}</b>
                </button>
              ))}
            </div>
            <div className="wb-state">
              <Headline s={summary} />
            </div>
          </div>
        )}
      </div>
      <AiReading review={review} act={act} onData={setData} />
      {error && tab !== "sections" && <div className="error wb-error">{error}</div>}
      {tab === "sections" ? (
        <Sections
          review={review}
          summary={summary}
          precedents={data.precedents ?? {}}
          act={act}
          error={error}
          clearError={clearError}
          selected={section}
          onSelect={setSection}
          goTo={setTab}
          openNote={(issueId) => setTab("main", issueId)}
        />
      ) : tab === "main" ? (
        <div className="wb-page">
          <Main review={review} summary={summary} precedents={data.precedents ?? {}} act={act} goTo={setTab} start={note} />
        </div>
      ) : (
        <div className="wb-page">
          <div className="wrap">
            {tab === "checklist" && <Checklists review={review} act={act} goToContract={() => setTab("main")} />}
            {tab === "paths" && <InvestorPaths review={review} />}
            {tab === "audit" && <AuditTrail review={review} />}
          </div>
        </div>
      )}
    </div>
  );
}

function AboutPop({ review }: { review: Review }) {
  const { ai, issues } = review.result;
  const byAi = issues.filter((i) => i.layer === "ai").length;
  return (
    <details className="pop">
      <summary>
        About<span className="wide-only"> this contract</span>
      </summary>
      <div>
        <p>
          <b>{review.fileName}</b>
        </p>
        <p>
          Added by {review.createdBy}, {when(review.createdAt)}
        </p>
        {ai.status === "ok" && (
          <p>
            The AI has read it{ai.model && ` (${ai.model}${ai.finishedAt ? `, ${when(ai.finishedAt)}` : ""})`} and{" "}
            {byAi > 0 ? `added ${plural(byAi, "problem")}` : "added nothing to what the rules found"}.
            {ai.reusedFrom && (
              <>
                {" "}
                It had read the same text on {when(ai.reusedFrom.readAt)}, so that reading is used here.{" "}
                <Link href={`/reviews/${ai.reusedFrom.reviewId}`}>Open that contract</Link>
              </>
            )}
          </p>
        )}
      </div>
    </details>
  );
}
