"use client";
// The document as the app read it, with every quoted passage marked. It scrolls to the clause the
// chosen finding cites; clicking a mark opens that finding. The defined terms and key facts the
// app found are here too, to check that the document was read correctly.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Issue, Review } from "@core/types";
import { where } from "@core/review/export";
import { FACT_TEXT } from "../../components/badges";

interface Mark {
  from: number;
  to: number;
  issue: Issue;
  place: number; // which of the finding's quotes
}

// Marks never overlap: the chosen finding wins, then the shorter quote.
export function marksByParagraph(review: Review, currentId?: string): Map<number, Mark[]> {
  const all = new Map<number, Mark[]>();
  for (const issue of review.result.issues)
    issue.evidence.forEach((e, place) => {
      const at = e.found === false ? -1 : (review.result.doc.paragraphs[e.paraIdx]?.text.indexOf(e.quote) ?? -1);
      if (at < 0) return;
      all.set(e.paraIdx, [...(all.get(e.paraIdx) ?? []), { from: at, to: at + e.quote.length, issue, place }]);
    });
  for (const [p, list] of all) {
    const rank = (m: Mark) => (m.issue.id === currentId ? 0 : 1);
    const kept: Mark[] = [];
    for (const m of [...list].sort((a, b) => rank(a) - rank(b) || a.to - a.from - (b.to - b.from)))
      if (!kept.some((k) => m.from < k.to && k.from < m.to)) kept.push(m);
    all.set(
      p,
      kept.sort((a, b) => a.from - b.from),
    );
  }
  return all;
}

export function DocumentPane({
  review,
  current,
  place,
  visible,
  onPlace,
  onBack,
  onOpen,
}: {
  review: Review;
  current: Issue | null;
  place: number;
  visible: string; // the pane shown on a narrow screen; scrolling runs again when it changes
  onPlace: (n: number) => void;
  onBack: () => void;
  onOpen: (issueId: string, place: number) => void;
}) {
  const doc = review.result.doc;
  const [view, setView] = useState<"text" | "terms" | "facts">("text");
  const marks = useMemo(() => marksByParagraph(review, current?.id), [review, current?.id]);
  const box = useRef<HTMLDivElement | null>(null);
  const target = current?.evidence[place] ?? current?.evidence[0];

  useEffect(() => {
    const el = box.current;
    if (!el || view !== "text" || !target) return;
    const to = el.querySelector(`mark.on[data-place="${place}"]`) ?? el.querySelector(`[data-para="${target.paraIdx}"]`);
    if (!to || el.clientHeight === 0) return;
    const top = to.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - el.clientHeight * 0.35;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo?.({ top: Math.max(0, top), behavior: calm ? "auto" : "smooth" });
  }, [current?.id, place, view, visible, target]);

  return (
    <section className="pane pane-document" aria-label="Document">
      <div className="pane-bar">
        <button className="small-btn only-narrow" onClick={onBack}>
          ‹ Problem
        </button>
        <div className="seg">
          {(
            [
              ["text", "Document"],
              ["terms", `Defined terms ${doc.definitions.length}`],
              ["facts", "Key facts"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>
              {label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        {view === "text" && current && current.evidence.length > 1 && (
          <button className="link small" onClick={() => onPlace((place + 1) % current.evidence.length)}>
            Place {place + 1} of {current.evidence.length}, next
          </button>
        )}
      </div>
      <div className="pane-scroll" ref={box}>
        {view === "text" && (
          <div className="doc">
            {doc.paragraphs.map((p) => {
              const cited = target?.found === false && target.paraIdx === p.idx;
              return (
                <p key={p.idx} data-para={p.idx} className={`${p.isHeading ? "h" : ""} ${cited ? "cited" : ""}`}>
                  <Marked text={p.text} marks={marks.get(p.idx) ?? []} currentId={current?.id} onOpen={onOpen} />
                </p>
              );
            })}
          </div>
        )}
        {view === "terms" && (
          <ul className="facts">
            {doc.definitions.map((d, n) => (
              <li key={n}>
                <span>{d.term}</span>
                <span className="muted small">{where(d.sectionId)}</span>
              </li>
            ))}
          </ul>
        )}
        {view === "facts" && (
          <ul className="facts">
            {doc.facts.length === 0 && <li className="muted">No key facts were found.</li>}
            {doc.facts.map((f, n) => (
              <li key={n}>
                <span>
                  <b>{FACT_TEXT[f.concept]}</b>: {f.value}
                </span>
                <span className="muted small">{where(f.sectionId)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function Marked({
  text,
  marks,
  currentId,
  onOpen,
}: {
  text: string;
  marks: Mark[];
  currentId?: string;
  onOpen: (issueId: string, place: number) => void;
}) {
  if (marks.length === 0) return text;
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.from > at) out.push(text.slice(at, m.from));
    out.push(
      <mark
        key={m.from}
        className={`${m.issue.severity} ${m.issue.id === currentId ? "on" : ""}`}
        data-place={m.place}
        title={m.issue.title}
        onClick={() => onOpen(m.issue.id, m.place)}
      >
        {text.slice(m.from, m.to)}
      </mark>,
    );
    at = m.to;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
