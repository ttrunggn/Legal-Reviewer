"use client";
// Screens 3 and 4 for one document: findings, the checklist for the fund, the parsed document and the audit trail.
import { use, useCallback, useEffect, useState } from "react";
import type { Readiness, Review, ReviewSummary } from "@core/types";
import type { PrecedentMatch } from "@core/learning/precedents";
import type { ReviewAction } from "@core/review/workflow";
import { getActor } from "../../components/actor";
import { ReadyBadge } from "../../components/badges";
import { Findings } from "./findings";
import { Checklists } from "./checklists";
import { InvestorPaths } from "./paths";
import { DocumentView } from "./document";
import { AuditTrail } from "./audit";

export interface Loaded {
  review: Review;
  readiness: Readiness;
  summary: ReviewSummary;
  precedents?: Record<string, PrecedentMatch[]>;
}
export type Act = (action: ReviewAction) => Promise<boolean>;

const TABS = ["Findings", "Checklist for the fund", "Investor paths", "Document", "Audit trail"] as const;

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Loaded | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Findings");
  const [error, setError] = useState("");
  const [focusPara, setFocusPara] = useState<number | null>(null);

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
        return false;
      }
      setData(j);
      return true;
    },
    [id],
  );

  if (error && !data) return <div className="error">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;
  const { review, readiness, summary } = data;
  const withPrecedent = Object.keys(data.precedents ?? {}).filter((id) => review.decisions[id] === undefined).length;
  const doc = review.result.doc;
  const ai = review.result.ai;
  const openChecklists = review.checklists.filter((c) => c.status !== "answered").length;

  return (
    <>
      <div className="row">
        <h1 style={{ margin: 0 }}>{review.fileName}</h1>
        <ReadyBadge r={readiness} />
      </div>
      <p className="muted small">
        {doc.docType} · {doc.paragraphs.length} paragraphs · {doc.sections.length} sections · {doc.definitions.length} defined terms ·
        checks: {review.result.checkPacks.join(" + ")} · started by {review.createdBy}, {new Date(review.createdAt).toLocaleString()}
      </p>
      <div className="grid cols4">
        <div className="panel">
          <div className="muted small">Open S1 (blocks digitization)</div>
          <div className="stat" style={{ color: "var(--s1)" }}>
            {summary.counts.openS1}
          </div>
        </div>
        <div className="panel">
          <div className="muted small">Open S2 (conditions)</div>
          <div className="stat" style={{ color: "var(--s2)" }}>
            {summary.counts.openS2}
          </div>
        </div>
        <div className="panel">
          <div className="muted small">Sent to fund, no answer yet</div>
          <div className="stat">{summary.counts.withFund}</div>
        </div>
        <div className="panel">
          <div className="muted small">AI layer{ai.source === "file" ? " (findings file, not a live model)" : ""}</div>
          <div style={{ fontWeight: 600 }}>
            {ai.status === "ok"
              ? `${ai.kept} added${ai.source === "file" ? " from file" : ""}`
              : ai.status === "skipped-no-key"
                ? "Off (no key)"
                : ai.status === "not-run"
                  ? "Not run"
                  : "Error"}
          </div>
          <div className="small muted">
            {ai.status === "ok" ? `${ai.model}; ${ai.needsReview ?? 0} need human review (quote not found)` : ai.message}
          </div>
        </div>
      </div>
      {readiness === "blocked" && (
        <div className="note">
          Not ready to digitize: every S1 item must be answered by the fund (through a checklist) or dismissed with a reason.
        </div>
      )}
      {withPrecedent > 0 && (
        <div className="note precedent-note">
          {withPrecedent} open finding(s) look like items a fund has answered before. The earlier answer is shown on each one as a
          suggestion; nothing is decided for you.
        </div>
      )}
      {doc.warnings.length > 0 && (
        <div className="note">
          <b>Reading notes:</b> {doc.warnings.join(" ")}
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Findings"
              ? ` (${review.result.issues.length})`
              : t === "Checklist for the fund"
                ? ` (${openChecklists} open)`
                : t === "Investor paths"
                  ? ` (${(review.result.paths ?? []).filter((p) => p.problems.length).length} with problems)`
                  : ""}
          </button>
        ))}
      </div>
      {tab === "Findings" && (
        <Findings
          review={review}
          precedents={data.precedents ?? {}}
          act={act}
          onShow={(p) => {
            setFocusPara(p);
            setTab("Document");
          }}
          goChecklist={() => setTab("Checklist for the fund")}
        />
      )}
      {tab === "Checklist for the fund" && <Checklists review={review} act={act} />}
      {tab === "Investor paths" && <InvestorPaths review={review} />}
      {tab === "Document" && <DocumentView review={review} focus={focusPara} />}
      {tab === "Audit trail" && <AuditTrail review={review} />}
    </>
  );
}
