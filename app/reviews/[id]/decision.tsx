"use client";
// The question for the fund and what a person can do with one problem. The same part stands in the notes beside
// the contract and in the list of problems, so a decision made in one view is the decision in the other.
import { useState } from "react";
import type { Issue, Review } from "@core/types";
import type { Weighed } from "@core/review/legal";
import { questionOf, statusOf } from "@core/review/workflow";
import { STATUS_TEXT } from "../../components/badges";
import type { Act } from "./page";

const SET_ASIDE = "A small thing, set aside.";

// Where a problem stands, in a few words: "" while nobody has decided and somebody has to.
export function standing(review: Review, i: Issue, w: Weighed | undefined, live: boolean): string {
  const st = statusOf(review, i.id);
  if (st === "open" && live) return w?.weight === "worth" ? "Will be asked, unless you drop it" : "";
  if (st === "dismissed" && w?.weight === "small") return "Set aside";
  return st === "dismissed" && w?.weight === "back" ? "Settled" : STATUS_TEXT[st];
}

export function Decision({ i, review, act, w, live }: { i: Issue; review: Review; act: Act; w?: Weighed; live: boolean }) {
  const [mode, setMode] = useState<"" | "drop" | "edit" | "found">("");
  const [text, setText] = useState("");
  const st = statusOf(review, i.id);
  const question = questionOf(review, i);
  const d = review.decisions[i.id];
  const reply = review.checklists.map((c) => c.responses[i.id]).findLast((r) => r);
  const open = (m: typeof mode, start = "") => {
    setMode(m);
    setText(start);
  };

  if (st !== "open" || !live) {
    const list = d?.checklistId;
    const undo = !live
      ? null
      : st === "dismissed"
        ? { type: "reopen" as const, issueId: i.id }
        : st === "on-checklist" && list
          ? { type: "remove-from-checklist" as const, checklistId: list, issueId: i.id }
          : null;
    return (
      <div className="decided">
        <p>
          <b>{standing(review, i, w, live)}.</b>{" "}
          {st === "on-checklist" || st === "sent-to-fund" ? question : reply && st.startsWith("fund-") ? reply.note : d?.note}
        </p>
        {undo && (
          <button className="link" onClick={() => act(undo)}>
            Undo
          </button>
        )}
      </div>
    );
  }

  const weight = w?.weight ?? "worth";
  const save = async () => {
    const ok = await act(
      mode === "edit"
        ? { type: "edit-question", issueId: i.id, text }
        : mode === "found"
          ? { type: "check-quote", issueId: i.id, note: text }
          : { type: "dismiss", issueId: i.id, note: text },
    );
    if (ok) setMode("");
  };
  if (mode !== "")
    return (
      <>
        <label>
          <b>{{ drop: "Why?", edit: "Question for the fund", found: "Where is it in the contract?" }[mode]}</b>
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="row">
          <button className="primary small-btn" disabled={!text.trim()} onClick={save}>
            {{ drop: "Close it", edit: "Save the question", found: "It is a real problem" }[mode]}
          </button>
          <button className="small-btn" onClick={() => setMode("")}>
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
          <button className="small-btn" onClick={() => act({ type: "set-aside", issueIds: [i.id], note: SET_ASIDE })}>
            Set it aside
          </button>
        ) : (
          <button
            className="small-btn"
            onClick={() =>
              open("drop", weight === "worth" ? "Not worth asking the fund." : weight === "back" ? "The new file settles it." : "")
            }
          >
            {weight === "worth" ? "Drop it…" : weight === "back" ? "It is settled…" : "Not a problem…"}
          </button>
        )}
        <button className="link" onClick={() => open("edit", question)}>
          Change the question
        </button>
      </div>
    </>
  );
}
