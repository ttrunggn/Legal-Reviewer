"use client";
// What a person needs to decide on one problem, and everything that can be done with it, in its note beside the
// contract: what the fund said before, the question, the decision, and taking the decision back.
import { useState } from "react";
import type { PrecedentMatch } from "@core/learning/precedents";
import type { Issue, Review } from "@core/types";
import type { Weighed } from "@core/review/legal";
import { isResolved, questionOf, statusOf } from "@core/review/workflow";
import { readingSections, sectionsOf } from "@core/signoff/sections";
import { BASIS_TEXT, STATUS_TEXT, when } from "../../components/badges";
import { answerText } from "./earlier";
import type { Act } from "./page";

const SET_ASIDE = "A small thing, set aside.";

// Where a problem stands, in a few words: "" while nobody has decided and somebody has to.
export function standing(review: Review, i: Issue, w: Weighed | undefined, live: boolean): string {
  const st = statusOf(review, i.id);
  if (st === "open" && live) return w?.weight === "worth" ? "Will be asked, unless you drop it" : "";
  if (st === "dismissed" && w?.weight === "small") return "Set aside";
  return st === "dismissed" && w?.weight === "back" ? "Settled" : STATUS_TEXT[st];
}

type Mode = "drop" | "edit" | "found" | "accept";
const FORM: Record<Mode, { ask: string; button: string }> = {
  drop: { ask: "Why?", button: "Close it" },
  edit: { ask: "Question for the fund", button: "Save the question" },
  found: { ask: "Where is it in the contract?", button: "It is a real problem" },
  accept: { ask: "On what condition does it go ahead?", button: "Go ahead with this condition" },
};

export function Decision({
  i,
  review,
  earlier,
  act,
  w,
  live,
  past,
}: {
  i: Issue;
  review: Review;
  earlier: PrecedentMatch[];
  act: Act;
  w?: Weighed;
  live: boolean;
  past: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState("");
  const st = statusOf(review, i.id);
  const question = questionOf(review, i);
  const check = review.quoteChecks?.[i.id];
  const open = (m: Mode | null, start = "") => {
    setMode(m);
    setText(start);
  };
  const source = (
    <>
      {check && (
        <p>
          <b>Found by {check.by}:</b> {check.note} <span className="muted">{when(check.at)}</span>
        </p>
      )}
      <p className="muted">
        Marked by {i.layer === "ai" ? "the AI" : "the rules"}: {BASIS_TEXT[i.basis]}.
      </p>
    </>
  );

  if (st !== "open" || !live)
    return (
      <>
        <Decided {...{ i, review, act, w, live, past }} />
        {source}
      </>
    );

  const weight = w?.weight ?? "worth";
  // The same answer can come from two places in the earlier contract; it is shown once.
  const said = w?.answer ? [] : earlier.filter((p, n) => earlier.findIndex((q) => q.answer.note === p.answer.note) === n);
  const noChange = earlier.find((p) => p.answer.outcome === "not-applicable" && !p.newPlace)?.answer.note;
  const reason = noChange && `The fund answered before: ${noChange}`; // where it is ready for a person to confirm
  if (mode)
    return (
      <>
        <label>
          <b>{FORM[mode].ask}</b>
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="row">
          <button
            className="primary small-btn"
            disabled={!text.trim()}
            onClick={async () => {
              const ok = await act(
                mode === "edit"
                  ? { type: "edit-question", issueId: i.id, text }
                  : { type: ({ drop: "dismiss", found: "check-quote", accept: "accept" } as const)[mode], issueId: i.id, note: text },
              );
              if (ok) setMode(null);
            }}
          >
            {FORM[mode].button}
          </button>
          <button className="small-btn" onClick={() => setMode(null)}>
            Cancel
          </button>
        </div>
      </>
    );
  return (
    <>
      {w?.answer && (
        <p>
          <b>The fund said:</b> {w.answer}
        </p>
      )}
      {said.map((p) => (
        <p key={p.answer.note}>
          <b>{p.sameDocument ? "Asked on the earlier version" : `Asked on ${p.fileName}`}:</b> {answerText(p)} &ldquo;{p.answer.note}&rdquo;{" "}
          <span className="muted">
            {p.answer.by}, {when(p.answer.at)}
          </span>
        </p>
      ))}
      <p className="ask-text">
        <b>Question for the fund:</b> {question}
      </p>
      <div className="row">
        {weight === "worth" ? (
          <span className="will-ask">Will be asked</span>
        ) : weight === "check" ? (
          <button className="small-btn" onClick={() => open("found")}>
            I found it in the contract…
          </button>
        ) : (
          <button
            className={`${weight === "small" ? "" : "primary"} small-btn`}
            onClick={() => act({ type: "add-to-checklist", issueIds: [i.id] })}
          >
            {weight === "back" ? "Ask again" : "Ask the fund"}
          </button>
        )}
        {weight === "small" ? (
          <button className="small-btn" onClick={() => act({ type: "set-aside", issueIds: [i.id], note: reason ?? SET_ASIDE })}>
            Set it aside
          </button>
        ) : (
          <button
            className="small-btn"
            onClick={() =>
              open(
                "drop",
                reason ?? (weight === "worth" ? "Not worth asking the fund." : weight === "back" ? "The new file settles it." : ""),
              )
            }
          >
            {weight === "worth" ? "Drop it…" : weight === "back" ? "It is settled…" : "Not a problem…"}
          </button>
        )}
        <button className="link" onClick={() => open("edit", question)}>
          Change the question
        </button>
        {i.severity === "S2" && (weight === "worth" || weight === "back") && (
          <button className="link" onClick={() => open("accept")}>
            Go ahead with a condition…
          </button>
        )}
      </div>
      {source}
    </>
  );
}

// What was decided, by whom and why, and the way back: until the questions are approved a question can be taken
// off, and a closed problem can be opened again until the fund has sent a newer file.
function Decided({ i, review, act, w, live, past }: { i: Issue; review: Review; act: Act; w?: Weighed; live: boolean; past: boolean }) {
  const st = statusOf(review, i.id);
  const d = review.decisions[i.id];
  const reply = review.checklists.map((c) => c.responses[i.id]).findLast((r) => r);
  const draft = review.checklists.find((c) => c.id === d?.checklistId && c.status === "draft");
  const asked = st === "on-checklist" || st === "sent-to-fund";
  const answered = st.startsWith("fund-") && reply;
  const undo = past
    ? null
    : isResolved(review, i.id)
      ? { type: "reopen" as const, issueId: i.id }
      : st === "on-checklist" && draft
        ? { type: "remove-from-checklist" as const, checklistId: draft.id, issueId: i.id }
        : null;
  const signed = !live && sectionsOf(readingSections(review.result.doc), i).some((id) => review.signOff.sections[id]);
  const by = answered || d;
  return (
    <div className="decided">
      <p>
        <b>{standing(review, i, w, live)}.</b> {asked ? questionOf(review, i) : answered ? answered.note : d?.note}{" "}
        {by && (
          <span className="muted">
            {by.by}, {when(by.at)}
          </span>
        )}
      </p>
      {undo && (
        <button className="link" onClick={() => act(undo)}>
          {live ? "Undo" : "Open it again"}
        </button>
      )}
      {undo && signed && <span className="muted"> Its section then has to be signed again.</span>}
    </div>
  );
}
