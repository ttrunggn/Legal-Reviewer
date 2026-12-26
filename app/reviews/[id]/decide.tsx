"use client";
// What a reviewer can do with one finding: put it on the checklist for the fund, dismiss it with a
// reason, or let it go ahead with a written condition. Used beside the section text and on the
// Findings tab, so the choices are the same in both places.
import { useState } from "react";
import type { Issue, Review } from "@core/types";
import { needsHumanReview, statusOf, type ReviewAction } from "@core/review/workflow";

export type DecideMode = "" | "dismiss" | "check" | "accept";

const FORM: Record<Exclude<DecideMode, "">, { ask: string; hint: string; button: string; danger?: boolean }> = {
  check: {
    ask: "Where in the contract is the problem?",
    hint: "e.g. Section 6.2, second sentence",
    button: "The problem is real",
  },
  dismiss: { ask: "Why is this not a problem?", hint: "", button: "Close it with this reason", danger: true },
  accept: {
    ask: "On what condition does this go ahead?",
    hint: "e.g. The form asks for the deadline as a free text field",
    button: "Go ahead with this condition",
  },
};
const ACTION = { check: "check-quote", dismiss: "dismiss", accept: "accept" } as const;

export function useDecide(clearError: () => void) {
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<DecideMode>("");
  const change = (m: DecideMode, text = "") => {
    clearError();
    setNote(text);
    setMode(m);
  };
  return { note, setNote, mode, change };
}

export function Decide({
  issue: i,
  review,
  form,
  error,
  decide,
  goToChecklist,
}: {
  issue: Issue;
  review: Review;
  form: ReturnType<typeof useDecide>;
  error: string;
  decide: (action: ReviewAction) => Promise<boolean>;
  goToChecklist: () => void;
}) {
  const { note, setNote, mode, change } = form;
  const st = statusOf(review, i.id);
  const unchecked = needsHumanReview(review, i);
  if (mode !== "") {
    const f = FORM[mode];
    return (
      <>
        <label htmlFor={`note-${i.id}`}>
          <b>{f.ask}</b> <span className="muted small">Kept in the history.</span>
        </label>
        <textarea id={`note-${i.id}`} autoFocus placeholder={f.hint} value={note} onChange={(e) => setNote(e.target.value)} />
        {error && <div className="error">{error}</div>}
        <div className="row">
          <button
            className={f.danger ? "danger" : "primary"}
            onClick={async () => {
              if (await decide({ type: ACTION[mode], issueId: i.id, note })) change("");
            }}
          >
            {f.button}
          </button>
          <button onClick={() => change("")}>Cancel</button>
        </div>
      </>
    );
  }
  return (
    <>
      {error && <div className="error">{error}</div>}
      <div className="row">
        {st === "open" && unchecked && (
          <button className="primary" onClick={() => change("check")}>
            I checked the document…
          </button>
        )}
        {st === "open" && !unchecked && (
          <button className="primary" onClick={() => decide({ type: "add-to-checklist", issueIds: [i.id] })}>
            Ask the fund
          </button>
        )}
        {st === "open" && !unchecked && i.severity === "S2" && <button onClick={() => change("accept")}>Go ahead with a condition…</button>}
        {st === "open" && <button onClick={() => change("dismiss")}>Not a problem…</button>}
        {(st === "on-checklist" || st === "sent-to-fund") && <button onClick={goToChecklist}>See the questions</button>}
        {st !== "open" && st !== "on-checklist" && st !== "sent-to-fund" && (
          <button onClick={() => decide({ type: "reopen", issueId: i.id })}>Reopen</button>
        )}
      </div>
    </>
  );
}
