"use client";
// One document: where it stands, then the findings, the checklist for the fund, the investor paths
// and the audit trail. The document itself is always beside the findings.
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import type { Readiness, Review, ReviewSummary } from "@core/types";
import type { PrecedentMatch } from "@core/learning/precedents";
import type { ReviewAction } from "@core/review/workflow";
import type { ReviewTab } from "@core/review/present";
import { getActor } from "../../components/actor";
import { BlockerBar, Headline, plural, when } from "../../components/badges";
import { Findings } from "./findings";
import { Checklists } from "./checklists";
import { InvestorPaths } from "./paths";
import { AuditTrail } from "./audit";

export interface Loaded {
  review: Review;
  readiness: Readiness;
  summary: ReviewSummary;
  precedents?: Record<string, PrecedentMatch[]>;
}
// Sends one decision to the server. Returns the changed review, or null when it was refused (the
// reason is then shown on the page).
export type Act = (action: ReviewAction) => Promise<Review | null>;

const TABS: [ReviewTab, string][] = [
  ["findings", "Findings"],
  ["checklist", "Checklist for the fund"],
  ["paths", "Investor paths"],
  ["audit", "Audit trail"],
];
// The open tab is kept in the address (#checklist), so a link or a reload comes back to it.
const tabFromAddress = (): ReviewTab =>
  (typeof window !== "undefined" && TABS.find(([k]) => `#${k}` === window.location.hash)?.[0]) || "findings";

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Loaded | null>(null);
  const [tab, setTabState] = useState<ReviewTab>(tabFromAddress);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");

  const setTab = (t: ReviewTab) => {
    setError("");
    setTabState(t);
    window.history.replaceState(window.history.state, "", `#${t}`);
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
      const r = await fetch(`/api/reviews/${id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actor: getActor(), action }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error);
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
  const badPaths = (review.result.paths ?? []).filter((p) => p.problems.length).length;
  const c = summary.checklist;
  const count: Record<ReviewTab, string> = {
    findings: summary.counts.undecided > 0 ? `${summary.counts.undecided} to decide` : "all decided",
    checklist: c ? `C-${c.number} ${c.status}` : "not started",
    paths: badPaths > 0 ? `${badPaths} with problems` : "no problems",
    audit: "",
  };

  return (
    <div className="wb">
      <div className="wb-head">
        <div className="row">
          <h1 title={summary.title}>{summary.title}</h1>
          <span className="muted small file">{review.fileName}</span>
          <span className="spacer" />
          <AiPop review={review} />
          {review.result.doc.warnings.length > 0 && (
            <details className="pop">
              <summary>{plural(review.result.doc.warnings.length, "reading note")}</summary>
              <div>
                {review.result.doc.warnings.map((w, n) => (
                  <p key={n}>{w}</p>
                ))}
              </div>
            </details>
          )}
          <AboutPop review={review} />
        </div>
        <div className="wb-nav">
          <div className="tabs" role="tablist">
            {TABS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                <b>{label}</b>
                {count[k] && <span> {count[k]}</span>}
              </button>
            ))}
          </div>
          <div className="wb-state">
            <Headline s={summary} />
            <BlockerBar s={summary} />
          </div>
        </div>
      </div>
      {error && tab !== "findings" && <div className="error wb-error">{error}</div>}
      {tab === "findings" ? (
        <Findings
          review={review}
          summary={summary}
          precedents={data.precedents ?? {}}
          act={act}
          error={error}
          clearError={clearError}
          selected={selected}
          onSelect={setSelected}
          goTo={setTab}
        />
      ) : (
        <div className="wb-page">
          <div className="wrap">
            {tab === "checklist" && <Checklists review={review} act={act} goToFindings={() => setTab("findings")} />}
            {tab === "paths" && <InvestorPaths review={review} />}
            {tab === "audit" && <AuditTrail review={review} />}
          </div>
        </div>
      )}
    </div>
  );
}

// Where the AI findings came from. The label itself says when they are read from a file, so nobody
// takes them for a live model's work.
function AiPop({ review }: { review: Review }) {
  const ai = review.result.ai;
  const fromFile = ai.source === "file";
  const label =
    ai.status === "ok"
      ? fromFile
        ? "AI layer (findings file, not a live model)"
        : `AI layer: ${plural(ai.kept ?? 0, "finding")}`
      : ai.status === "skipped-no-key"
        ? "AI layer off (no key)"
        : ai.status === "not-run"
          ? "AI layer not run"
          : "AI layer error";
  return (
    <details className={`pop ${fromFile ? "simulated" : ""}`}>
      <summary>{label}</summary>
      <div>
        {ai.status === "ok" ? (
          <>
            <p>
              <b>
                {plural(ai.kept ?? 0, "finding")} added{fromFile ? " from file" : ""}
              </b>{" "}
              ({ai.model}).
            </p>
            {!!ai.needsReview && (
              <p>
                {ai.needsReview} {ai.needsReview === 1 ? "needs" : "need"} human review: the quoted words were not found in the document.
              </p>
            )}
            {fromFile && <p className="muted">Written in advance. Not a measurement of any model.</p>}
          </>
        ) : (
          <p>{ai.message ?? "Only the rule checks ran on this document."}</p>
        )}
      </div>
    </details>
  );
}

function AboutPop({ review }: { review: Review }) {
  const doc = review.result.doc;
  return (
    <details className="pop">
      <summary>
        About<span className="wide-only"> this document</span>
      </summary>
      <div>
        <p>
          <b>{review.fileName}</b>
        </p>
        <p>
          {doc.paragraphs.length} paragraphs · {doc.sections.length} sections · {doc.definitions.length} defined terms
        </p>
        <p>
          Read as: {doc.docType}. Checks: {review.result.checkPacks.join(" + ")}
        </p>
        <p>
          Started by {review.createdBy}, {when(review.createdAt)}
        </p>
        <p className="muted">
          The app flags and suggests only. It never edits the fund&apos;s document. <Link href="/governance">Governance</Link>
        </p>
      </div>
    </details>
  );
}
