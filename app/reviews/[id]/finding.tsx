"use client";
// One finding: what is wrong, the exact words in the document, what the fund would be asked, any
// earlier answer from the same fund, and the two decisions a reviewer can make: put it on the
// checklist for the fund, or dismiss it with a reason. The decisions stay at the bottom of the
// screen however long the finding is.
import { useState } from "react";
import type { Issue, Review } from "@core/types";
import { fundAction, groupOf, needsHumanReview, statusOf, type ReviewAction } from "@core/review/workflow";
import { excerpt, leadText } from "@core/review/present";
import { where } from "@core/review/export";
import type { PrecedentMatch } from "@core/learning/precedents";
import { BASIS_TEXT, STATUS_TEXT, Sev, StatusBadge, when } from "../../components/badges";

const RESOLUTION_TEXT = {
  "auto-fix": "Exact correction proposed",
  reviewer: "Fund can answer directly",
  counsel: "Fund's legal counsel should confirm",
} as const;

// The fund said it was resolved, and it is still in a later version of the same document.
const isRepeat = (p: PrecedentMatch) => p.sameDocument && !p.newPlace && p.answer.outcome === "resolved";
// What the fund answered, in words. The same kind of error in a clause the fund was not asked about
// is only similar: the fund never said that one was resolved.
function answerText(p: PrecedentMatch) {
  if (isRepeat(p)) return "the fund said this was resolved, but it is still in this version.";
  if (p.answer.outcome === "resolved") return p.newPlace ? "the fund resolved a similar error in another clause." : "the fund resolved it.";
  return p.newPlace ? "the fund said no change is needed on a similar item in another clause." : "the fund said no change is needed.";
}

export function FindingDetail({
  issue: i,
  review,
  precedents,
  error,
  clearError,
  place,
  onPlace,
  decide,
  goToChecklist,
}: {
  issue: Issue;
  review: Review;
  precedents: PrecedentMatch[];
  error: string;
  clearError: () => void;
  place: number;
  onPlace: (n: number) => void;
  decide: (action: ReviewAction) => Promise<boolean>;
  goToChecklist: () => void;
}) {
  const st = statusOf(review, i.id);
  const decision = review.decisions[i.id];
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"" | "dismiss" | "check">("");
  const unchecked = needsHumanReview(review, i);
  const check = review.quoteChecks?.[i.id];
  const fromFile = review.result.ai.source === "file";
  const ask = fundAction(i);
  const changeMode = (m: typeof mode, text = "") => {
    clearError();
    setNote(text);
    setMode(m);
  };
  // The same answer can come from two places in the earlier document; it is shown once.
  const earlier =
    st === "open"
      ? precedents.filter((p, n) => precedents.findIndex((q) => q.answer.note === p.answer.note && q.reviewId === p.reviewId) === n)
      : [];

  const earlierAnswer = (p: PrecedentMatch, n: number) => (
    <div key={n} className={`precedent ${isRepeat(p) ? "recurring" : ""}`}>
      <b>
        {p.sameDocument ? `Earlier version of this document (${p.checklist})` : `Similar finding in ${p.fileName} (${p.checklist})`}:{" "}
        {answerText(p)}
      </b>
      <blockquote>&ldquo;{p.answer.note}&rdquo;</blockquote>
      <p className="small muted">
        Recorded by {p.answer.by}, {when(p.answer.at)}
      </p>
      {p.answer.outcome === "not-applicable" && mode !== "dismiss" && (
        <button
          className="small-btn"
          onClick={() => changeMode("dismiss", `Fund answered in ${p.fileName} (${p.checklist}): ${p.answer.note}`)}
        >
          Use this answer to dismiss…
        </button>
      )}
    </div>
  );

  return (
    <>
      <div className="pane-scroll">
        <article className={`finding ${i.severity}`}>
          <div className="row">
            <Sev s={i.severity} />
            {st !== "open" && <StatusBadge s={st} />}
            {i.needsReview && (
              <span className="pill review" title="The AI quoted text that was not found in the document">
                {check ? "Checked by a person" : "Needs human review"}
              </span>
            )}
          </div>
          <h2>{i.title}</h2>
          {unchecked && (
            <div className="note">
              The AI layer quoted text that is <b>not in the document</b>. It may be a paraphrase or an invented clause. Read the document;
              if the problem is real, record where it is. Otherwise dismiss it.
            </div>
          )}
          {earlier.filter(isRepeat).map(earlierAnswer)}
          <p>{leadText(i, ask)}</p>

          <div className="quotes">
            {i.evidence.map((e, n) => (
              <button
                key={n}
                className={`quote ${e.found === false ? "unverified" : ""} ${n === place ? "on" : ""}`}
                aria-pressed={n === place}
                onClick={() => onPlace(n)}
              >
                <span className="quote-head">
                  <b>{e.found === false ? "Quote claimed by the AI, not found in the document" : where(e.sectionId)}</b>
                  <span className="muted">{e.found === false ? "Show the paragraph it cited" : "Show"}</span>
                </span>
                <Quoted issue={i} text={review.result.doc.paragraphs[e.paraIdx]?.text ?? ""} quote={e.quote} found={e.found !== false} />
              </button>
            ))}
          </div>

          <h3>{groupOf(i) === "clarify" ? "Question for the fund" : "What we ask of the fund"}</h3>
          <p className="ask">{ask}</p>
          <p className="small muted">{RESOLUTION_TEXT[i.resolution]}</p>
          {i.fix && (
            <p className="fix">
              Proposed correction: <del>{i.fix.find}</del> → <ins>{i.fix.replace}</ins>
            </p>
          )}

          {earlier.filter((p) => !isRepeat(p)).map(earlierAnswer)}

          {check && (
            <div className="note">
              <b>Checked by {check.by}</b>, {when(check.at)}: {check.note}
            </div>
          )}
          {decision && (
            <div className="decision">
              <b>{STATUS_TEXT[decision.status]}</b> by {decision.by}, {when(decision.at)}
              {decision.note && <blockquote>&ldquo;{decision.note}&rdquo;</blockquote>}
            </div>
          )}

          <p className="found-by small muted">
            {i.layer === "ai" ? (
              <>
                Found by: <b>{fromFile ? "AI layer (file, not a live model)" : "AI layer"}</b>, confidence {Math.round(i.confidence * 100)}
                %.
              </>
            ) : (
              <>Found by: rule check {i.ruleId}.</>
            )}{" "}
            Severity {i.severity}. Basis {i.basis}: {BASIS_TEXT[i.basis]}.
          </p>
        </article>
      </div>

      <div className="decide">
        {mode === "" && error && <div className="error">{error}</div>}
        {mode === "check" && (
          <>
            <label htmlFor="note">
              <b>Where in the document is the problem?</b>
            </label>
            <textarea
              id="note"
              autoFocus
              placeholder="e.g. Section 6.2, second sentence"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {error && <div className="error">{error}</div>}
            <div className="row">
              <button
                className="primary"
                onClick={async () => {
                  if (await decide({ type: "check-quote", issueId: i.id, note })) changeMode("");
                }}
              >
                The problem is real
              </button>
              <button onClick={() => changeMode("")}>Cancel</button>
            </div>
          </>
        )}
        {mode === "dismiss" && (
          <>
            <label htmlFor="note">
              <b>Why is this not an issue?</b> <span className="muted small">Kept in the audit trail.</span>
            </label>
            <textarea id="note" autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
            {error && <div className="error">{error}</div>}
            <div className="row">
              <button className="danger" onClick={() => decide({ type: "dismiss", issueId: i.id, note })}>
                Dismiss with this reason
              </button>
              <button onClick={() => changeMode("")}>Cancel</button>
            </div>
          </>
        )}
        {mode === "" && (
          <div className="row">
            {st === "open" && unchecked && (
              <button className="primary" onClick={() => changeMode("check")}>
                I checked the document…
              </button>
            )}
            {st === "open" && !unchecked && (
              <button className="primary" onClick={() => decide({ type: "add-to-checklist", issueIds: [i.id] })}>
                Add to checklist
              </button>
            )}
            {st === "open" && <button onClick={() => changeMode("dismiss")}>Not an issue…</button>}
            {(st === "dismissed" || st === "fund-resolved" || st === "fund-not-applicable") && (
              <button onClick={() => decide({ type: "reopen", issueId: i.id })}>Reopen</button>
            )}
            {(st === "on-checklist" || st === "sent-to-fund") && <button onClick={goToChecklist}>Go to the checklist</button>}
          </div>
        )}
      </div>
    </>
  );
}

// The quoted words, marked. A short quote is shown inside its sentence; in a long quote about two
// conflicting values, only the value is marked.
function Quoted({ issue, text, quote, found }: { issue: Issue; text: string; quote: string; found: boolean }) {
  if (!found) return <span className="words">&ldquo;{quote}&rdquo;</span>;
  let part = { before: "", quote, after: "" };
  if (quote.length <= 60) part = excerpt(text, quote);
  else {
    const values = issue.title.match(/differs: (.+) vs (.+)$/)?.slice(1) ?? [];
    const v = values.find((x) => quote.includes(x));
    if (!v) return <span className="words">{quote}</span>;
    const at = quote.indexOf(v);
    part = { before: quote.slice(0, at), quote: v, after: quote.slice(at + v.length) };
  }
  return (
    <span className="words">
      {part.before}
      <mark className={issue.severity}>{part.quote}</mark>
      {part.after}
    </span>
  );
}
