"use client";
// The state of the AI reading, above the findings. While the AI reads, and when it failed or was not
// allowed to run, this line stays in view: the notes then hold only what the rules found.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { isUnread } from "@core/review/ai-reading";
import type { Review } from "@core/types";
import { needName } from "../../components/ask-name";
import { plural, when } from "../../components/badges";
import { readingsLeft, useConfig } from "../../components/config-note";
import type { Act, Loaded } from "./page";

const ASK_EVERY_MS = 8000;

export function AiReading({ review, act, onData }: { review: Review; act: Act; onData: (d: Loaded) => void }) {
  const ai = review.result.ai;
  const cfg = useConfig();
  const running = ai.status === "running";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState<string | null>(null); // the reason for going on without the AI
  const [arrived, setArrived] = useState("");
  const latest = useRef(onData);
  useEffect(() => {
    latest.current = onData;
  }, [onData]);

  // Asks the server every few seconds, and loads the review again once the reading has ended.
  useEffect(() => {
    if (!running) return;
    let live = true;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const { status } = await (await fetch(`/api/reviews/${review.id}/ai`)).json();
        if (!live || !status || status === "running") return;
        const r = await fetch(`/api/reviews/${review.id}`);
        if (!live || !r.ok) return;
        const d = (await r.json()) as Loaded;
        const now = d.review.result.ai;
        if (now.status === "ok")
          setArrived([`The AI has finished reading. ${plural(now.kept ?? 0, "problem")} added.`, now.partial].filter(Boolean).join(" "));
        latest.current(d);
      } catch {
        // The connection was lost for a moment; the next round asks again.
      }
    }, ASK_EVERY_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [running, review.id]);

  const askAgain = async () => {
    const actor = await needName();
    if (actor === null) return;
    setBusy(true);
    setError("");
    setArrived("");
    try {
      const r = await fetch(`/api/reviews/${review.id}/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actor }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const now = (j as Loaded).review.result.ai;
      if (now.status === "ok") setArrived(`${plural(now.kept ?? 0, "problem")} added from the earlier AI reading of the same text.`);
      onData(j);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  if (!arrived && (ai.partial || (ai.status === "not-run" && ai.message)))
    return (
      <div className="note ai-line">
        <p>
          {ai.partial ?? (
            <>
              <b>The AI has not read this contract.</b> {ai.message} Only what the rules found is marked.
            </>
          )}
        </p>
      </div>
    );
  if (!isUnread(ai))
    return arrived ? (
      <div className="note ai-line" role="status">
        <p>{arrived}</p>
        <button className="link" onClick={() => setArrived("")} aria-label="Close this message">
          ×
        </button>
      </div>
    ) : null;

  if (running)
    return (
      <div className="note ai-line" role="status">
        <p>
          <b>The AI is still reading this contract.</b> Only what the rules found is marked. What the AI finds is added here when it
          finishes, usually within a few minutes. You can start deciding now, or close the page and come back.
          <span className="muted"> Asked for {when(ai.requestedAt ?? review.createdAt)}.</span>
        </p>
      </div>
    );

  return (
    <div className="error ai-line" role="alert">
      <div>
        <p>
          <b>The AI has not read this contract.</b> {ai.message} Only what the rules found is marked: nobody has looked for problems that
          only show when the text is read for its meaning.
          {ai.sameAs && (
            <>
              {" "}
              <Link href={`/reviews/${ai.sameAs}`}>Open the other contract</Link>
            </>
          )}
        </p>
        {error && <p>{error}</p>}
        {note !== null && (
          <div className="row">
            <input
              type="text"
              aria-label="Why go on without the AI"
              placeholder="Why go on without the AI? Kept in the history."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button className="small-btn" disabled={!note.trim()} onClick={() => act({ type: "go-on-without-ai", note })}>
              Go on without the AI
            </button>
            <button className="link" onClick={() => setNote(null)}>
              Cancel
            </button>
          </div>
        )}
      </div>
      {note === null && (
        <div className="row">
          {cfg?.ai && ai.status !== "skipped-size" && (
            <button className="small-btn" disabled={busy} onClick={askAgain} title={readingsLeft(cfg)}>
              {busy ? "Asking…" : ai.status === "skipped-same" ? "Use that reading" : "Ask the AI again"}
            </button>
          )}
          <button className="small-btn" onClick={() => setNote("")}>
            Go on without the AI…
          </button>
        </div>
      )}
    </div>
  );
}
