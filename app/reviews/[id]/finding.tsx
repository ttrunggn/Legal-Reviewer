"use client";
// One finding: what is wrong, the exact words in the document, what the fund would be asked, any
// earlier answer from the same fund, and what a reviewer can do with it (see decide.tsx). The decisions stay at the bottom of the
// screen however long the finding is.
import type { Issue, Review } from "@core/types";
import { questionOf, groupOf, needsHumanReview, statusOf, type ReviewAction } from "@core/review/workflow";
import { leadText } from "@core/review/present";
import { where } from "@core/review/export";
import type { PrecedentMatch } from "@core/learning/precedents";
import { BASIS_TEXT, STATUS_TEXT, Sev, StatusBadge, when } from "../../components/badges";
import { Decide, useDecide } from "./decide";
import { Quoted } from "./quotes";

const RESOLUTION_TEXT = {
  "auto-fix": "Exact correction proposed",
  reviewer: "Fund can answer directly",
  counsel: "Fund's legal counsel should confirm",
} as const;

// The fund said it was resolved, and it is still in a later version of the same document.
export const isRepeat = (p: PrecedentMatch) => p.sameDocument && !p.newPlace && p.answer.outcome === "resolved";
// What the fund answered, in words. The same kind of error in a clause the fund was not asked about
// is only similar: the fund never said that one was resolved.
export function answerText(p: PrecedentMatch) {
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
  const form = useDecide(clearError);
  const unchecked = needsHumanReview(review, i);
  const check = review.quoteChecks?.[i.id];
  const ask = questionOf(review, i);
  // The same answer can come from two places in the earlier document; it is shown once.
  const earlier =
    st === "open"
      ? precedents.filter((p, n) => precedents.findIndex((q) => q.answer.note === p.answer.note && q.reviewId === p.reviewId) === n)
      : [];

  const earlierAnswer = (p: PrecedentMatch, n: number) => (
    <div key={n} className={`precedent ${isRepeat(p) ? "recurring" : ""}`}>
      <b>
        {p.sameDocument ? `Earlier version of this contract (${p.checklist})` : `Similar problem in ${p.fileName} (${p.checklist})`}:{" "}
        {answerText(p)}
      </b>
      <blockquote>&ldquo;{p.answer.note}&rdquo;</blockquote>
      <p className="small muted">
        Recorded by {p.answer.by}, {when(p.answer.at)}
      </p>
      {p.answer.outcome === "not-applicable" && form.mode !== "dismiss" && (
        <button
          className="small-btn"
          onClick={() => form.change("dismiss", `Fund answered in ${p.fileName} (${p.checklist}): ${p.answer.note}`)}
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
              <span className="pill review" title="The AI quoted words that are not in the contract">
                {check ? "Checked by a person" : "Words not in the contract"}
              </span>
            )}
          </div>
          <h2>{i.title}</h2>
          {unchecked && (
            <div className="note">
              The AI quoted words that are <b>not in the contract</b>, so it may be wrong. Read the contract. If the problem is real, say
              where it is. If not, close it.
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
                  <b>{e.found === false ? "Quoted by the AI. These words are not in the contract" : where(e.sectionId)}</b>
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
            Found by {i.layer === "ai" ? "the AI" : "the rules"}. How sure: {BASIS_TEXT[i.basis]}.
          </p>
        </article>
      </div>

      <div className="decide">
        <Decide issue={i} review={review} form={form} error={error} decide={decide} goToChecklist={goToChecklist} />
      </div>
    </>
  );
}
