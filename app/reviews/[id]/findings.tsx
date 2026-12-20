"use client";
// Screen 3: the issue list. Each finding shows the exact clause it cites, its labels (severity,
// basis, layer), what the fund would be asked to do, and the two decisions a reviewer can make:
// put it on the checklist for the fund, or dismiss it with a reason.
import { useMemo, useState } from "react";
import type { Issue, Review } from "@core/types";
import { GROUP_TITLE, fundAction, groupOf, needsHumanReview, statusOf } from "@core/review/workflow";
import { where } from "@core/review/export";
import { BasisBadge, Sev, StatusBadge } from "../../components/badges";
import type { Act } from "./page";
import type { PrecedentMatch } from "@core/learning/precedents";

const RESOLUTION_TEXT = {
  "auto-fix": "Exact correction proposed",
  reviewer: "Fund can answer directly",
  counsel: "Fund's legal counsel should confirm",
} as const;

export function Findings({
  review,
  precedents,
  act,
  onShow,
  goChecklist,
}: {
  review: Review;
  precedents: Record<string, PrecedentMatch[]>;
  act: Act;
  onShow: (para: number) => void;
  goChecklist: () => void;
}) {
  const issues = review.result.issues;
  const [sev, setSev] = useState("all");
  const [basis, setBasis] = useState("all");
  const [status, setStatus] = useState("open");
  const [layer, setLayer] = useState("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const shown = useMemo(
    () =>
      issues.filter((i) => {
        const st = statusOf(review, i.id);
        return (
          (sev === "all" || i.severity === sev) &&
          (basis === "all" || i.basis === basis) &&
          (layer === "all" || i.layer === layer) &&
          (status === "all" || (status === "open" ? st === "open" : st !== "open"))
        );
      }),
    [issues, review, sev, basis, status, layer],
  );

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const pickAllShown = () =>
    setPicked(new Set(shown.filter((i) => statusOf(review, i.id) === "open" && !needsHumanReview(review, i)).map((i) => i.id)));
  const addPicked = async () => {
    if (await act({ type: "add-to-checklist", issueIds: Array.from(picked) })) {
      setPicked(new Set());
      goChecklist();
    }
  };

  return (
    <>
      <div className="filters">
        <select value={sev} onChange={(e) => setSev(e.target.value)}>
          <option value="all">All severities</option>
          <option>S1</option>
          <option>S2</option>
          <option>S3</option>
        </select>
        <select value={basis} onChange={(e) => setBasis(e.target.value)}>
          <option value="all">All bases</option>
          <option value="A">A Literal</option>
          <option value="B">B Needs interpretation</option>
          <option value="C">C Early signal</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Open</option>
          <option value="done">Decided</option>
          <option value="all">All statuses</option>
        </select>
        <select value={layer} onChange={(e) => setLayer(e.target.value)}>
          <option value="all">Rules and AI</option>
          <option value="rule">Rule checks</option>
          <option value="ai">AI layer</option>
        </select>
        <span className="muted small">{shown.length} shown</span>
        <span className="spacer" />
        <button onClick={pickAllShown}>Select all shown</button>
        <button className="primary" disabled={picked.size === 0} onClick={addPicked}>
          Add selected to checklist ({picked.size})
        </button>
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        Anduin does not change the fund&apos;s documents. Each finding either goes on the checklist sent back to the fund, or is dismissed
        with a reason. It counts as done when the fund has answered it.
      </p>
      {shown.length === 0 && <div className="panel muted">Nothing matches these filters.</div>}
      {shown.map((i) => (
        <IssueCard
          key={i.id}
          issue={i}
          review={review}
          precedents={precedents[i.id] ?? []}
          act={act}
          picked={picked.has(i.id)}
          onPick={() => toggle(i.id)}
          onShow={onShow}
        />
      ))}
    </>
  );
}

function IssueCard({
  issue: i,
  review,
  precedents,
  act,
  picked,
  onPick,
  onShow,
}: {
  issue: Issue;
  review: Review;
  precedents: PrecedentMatch[];
  act: Act;
  picked: boolean;
  onPick: () => void;
  onShow: (p: number) => void;
}) {
  const st = statusOf(review, i.id);
  const decision = review.decisions[i.id];
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"" | "dismiss" | "check">("");
  const unchecked = needsHumanReview(review, i);
  const check = review.quoteChecks?.[i.id];
  const fromFile = review.result.ai.source === "file";
  return (
    <div className={`panel issue ${i.severity}`}>
      <div className="row">
        {st === "open" && !unchecked && <input type="checkbox" checked={picked} onChange={onPick} title="Select to add to the checklist" />}
        <Sev s={i.severity} />
        <BasisBadge b={i.basis} />
        <span
          className="badge layer"
          title={i.layer === "ai" && fromFile ? "Read from a findings file written in advance, not from a live model" : undefined}
        >
          {i.layer === "ai" ? (fromFile ? "AI layer (file, not a live model)" : "AI layer") : `Rule ${i.ruleId}`}
        </span>
        <StatusBadge s={st} />
        {i.needsReview && (
          <span className="badge review" title="The AI quoted text that was not found in the document">
            {check ? "Checked by a person" : "Needs human review"}
          </span>
        )}
        <b>{i.title}</b>
      </div>
      {unchecked && (
        <div className="note small">
          The AI layer quoted text that is <b>not in the document</b>. It may be a paraphrase or an invented clause. Read the document; if
          the problem is real, record where it is. Otherwise dismiss it.
        </div>
      )}
      <p style={{ margin: "8px 0" }}>{i.description}</p>
      {i.evidence.map((e, n) => (
        <blockquote key={n} className={e.found === false ? "unverified" : undefined}>
          <span className="small muted">
            {e.found === false ? "Quote claimed by the AI, not found in the document" : where(e.sectionId)}
            {e.paraIdx >= 0 && (
              <>
                {" "}
                ·{" "}
                <a
                  href="#"
                  onClick={(ev) => {
                    ev.preventDefault();
                    onShow(e.paraIdx);
                  }}
                >
                  {e.found === false ? "show the paragraph it cited" : "show in document"}
                </a>
              </>
            )}
          </span>
          <div>&ldquo;{e.quote}&rdquo;</div>
        </blockquote>
      ))}
      {check && (
        <p className="small" style={{ margin: "6px 0" }}>
          <b>Checked by {check.by}</b>, {new Date(check.at).toLocaleString()}: {check.note}
        </p>
      )}
      {i.fix && (
        <div className="fix">
          Proposed correction: <del>{i.fix.find}</del> → <ins>{i.fix.replace}</ins>
        </div>
      )}
      <p className="small" style={{ margin: "6px 0" }}>
        <b>Ask of the fund ({GROUP_TITLE[groupOf(i)].toLowerCase()}):</b> {fundAction(i)}
      </p>
      <div className="row small muted" style={{ marginTop: 6 }}>
        <span>{RESOLUTION_TEXT[i.resolution]}</span>
        {i.layer === "ai" && <span>· model confidence {Math.round(i.confidence * 100)}%</span>}
      </div>
      {st === "open" &&
        precedents.map((p, n) => (
          <div key={n} className={`precedent ${p.answer.outcome === "resolved" && p.sameDocument ? "recurring" : ""}`}>
            <div className="small">
              <b>
                {p.sameDocument ? `Earlier version of this document (${p.checklist})` : `Similar finding in ${p.fileName} (${p.checklist})`}
                :
              </b>{" "}
              {p.answer.outcome === "resolved"
                ? p.sameDocument
                  ? "the fund said this was resolved, but it is still in this version."
                  : "the fund resolved it."
                : "the fund said no change is needed."}
            </div>
            <div className="small">
              Fund&apos;s answer: &ldquo;{p.answer.note}&rdquo;{" "}
              <span className="muted">
                (recorded by {p.answer.by}, {new Date(p.answer.at).toLocaleDateString()})
              </span>
            </div>
            {p.answer.outcome === "not-applicable" && mode === "" && (
              <button
                className="small-btn"
                onClick={() => {
                  setNote(`Fund answered in ${p.fileName} (${p.checklist}): ${p.answer.note}`);
                  setMode("dismiss");
                }}
              >
                Use this answer to dismiss…
              </button>
            )}
          </div>
        ))}
      {decision && (
        <p className="small" style={{ marginBottom: 0 }}>
          <StatusBadge s={decision.status} /> by {decision.by}, {new Date(decision.at).toLocaleString()}
          {decision.note ? `: ${decision.note}` : ""}
        </p>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        {st === "open" && unchecked && mode === "" && (
          <button className="primary" onClick={() => setMode("check")}>
            I checked the document…
          </button>
        )}
        {st === "open" && !unchecked && (
          <button className="primary" onClick={() => act({ type: "add-to-checklist", issueIds: [i.id] })}>
            Add to checklist
          </button>
        )}
        {st === "open" && mode === "" && <button onClick={() => setMode("dismiss")}>Not an issue…</button>}
        {(st === "dismissed" || st === "fund-resolved" || st === "fund-not-applicable") && (
          <button onClick={() => act({ type: "reopen", issueId: i.id })}>Reopen</button>
        )}
      </div>
      {mode === "check" && (
        <div style={{ marginTop: 8 }}>
          <textarea
            placeholder="Where in the document is the problem? (e.g. Section 6.2, second sentence)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="row">
            <button
              className="primary"
              onClick={async () => {
                if (await act({ type: "check-quote", issueId: i.id, note })) {
                  setMode("");
                  setNote("");
                }
              }}
            >
              The problem is real
            </button>
            <button onClick={() => setMode("")}>Cancel</button>
          </div>
        </div>
      )}
      {mode === "dismiss" && (
        <div style={{ marginTop: 8 }}>
          <textarea
            placeholder="Why is this not an issue? (kept in the audit trail)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="row">
            <button
              className="danger"
              onClick={async () => {
                if (await act({ type: "dismiss", issueId: i.id, note })) setMode("");
              }}
            >
              Dismiss with this reason
            </button>
            <button onClick={() => setMode("")}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
