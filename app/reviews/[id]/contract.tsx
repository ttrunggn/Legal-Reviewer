"use client";
// The full contract, with a note beside every problem, the way comments stand in a word processor. The exact
// words are marked. Where something is missing, a line stands in the text at the place it belongs. A problem
// in two places has a note at each, and one press goes from one to the other.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Review } from "@core/types";
import type { Weighed } from "@core/review/legal";
import { level, pieces, whyOf, type Mark, type Placed } from "@core/review/places";
import { letters, type Evidence } from "@core/review/evidence";
import { statusOf } from "@core/review/workflow";
import { where } from "@core/review/export";
import { Decision, standing } from "./decision";
import { EvidenceBox, ProofNote } from "./evidence";
import type { Act } from "./page";

export interface Spot {
  id: string; // the problem
  place: number; // which of its places; -1 = its note at the top, -2 = the paragraph the AI named
  jump: number; // counts up when the page has to scroll there
}

export function Contract({
  review,
  list,
  weights,
  at,
  go,
  toList,
  act,
  live,
  evidence,
}: {
  review: Review;
  evidence: Evidence | null; // switched on: what the AI finds fine
  list: Placed[];
  weights: Map<string, Weighed>;
  at: Spot | null;
  go: (id: string, place: number, jump?: boolean) => void;
  toList: (id: string) => void;
  act: Act;
  live: boolean;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const jump = at?.jump ?? 0;
  useEffect(() => {
    if (!jump || !at) return;
    const el = box.current && spotted(box.current, `${at.id} ${at.place}`);
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView?.({ block: "center", behavior: calm ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when somebody asked to go there
  }, [jump]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const again = () => align(el);
    again();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(again);
    watch.observe(el);
    return () => watch.disconnect();
  }, [review, at]);

  const byPara = useMemo(() => {
    const m = new Map<number, { p: Placed; place: number }[]>();
    for (const p of list) p.places.forEach((x, place) => m.set(x.para, [...(m.get(x.para) ?? []), { p, place }]));
    return m;
  }, [list]);
  // One note for each thing found fine, at its first words, and one at the place somebody has opened.
  const proofs = useMemo(() => {
    const m = new Map<number, { p: Evidence["fine"][number]; place: number }[]>();
    if (evidence)
      for (const p of [...evidence.fine, ...evidence.silent.filter((x) => x.id === at?.id)])
        p.spots.forEach((s, place) => m.set(s.para, [...(m.get(s.para) ?? []), { p, place }]));
    return m;
  }, [evidence, at?.id]);
  const nowhere = list.filter((p) => p.places.length === 0);
  const note = (p: Placed, place: number) => (
    <Note
      key={`${p.issue.id} ${place}`}
      p={p}
      place={place}
      on={at?.id === p.issue.id && (at.place === place || (at.place === -2 && place === -1))}
      {...{ review, go, toList, act, live }}
      w={weights.get(p.issue.id)}
    />
  );
  const tone = (p: Placed, place: number) => {
    const st = statusOf(review, p.issue.id);
    const closed = st === "dismissed" || st === "accepted" || st.startsWith("fund-");
    return `w-${closed ? "closed" : (weights.get(p.issue.id)?.weight ?? "worth")} ${at?.id !== p.issue.id ? "" : at.place === place ? "on here" : "on"}`;
  };

  return (
    <div className="contract" ref={box}>
      {evidence && <EvidenceBox e={evidence} review={review} go={go} />}
      {nowhere.length > 0 && (
        <section className="nowhere">
          <h3>
            {nowhere.every((p) => p.invented.length > 0)
              ? "Look this up yourself: the AI quotes words that are not in the contract, so nothing is marked"
              : "These have no place in the text, so nothing is marked"}
          </h3>
          {nowhere.map((p) => note(p, -1))}
        </section>
      )}
      <div className="paper">
        {review.result.doc.paragraphs.map((para) => {
          const here = byPara.get(para.idx) ?? [];
          const words = here
            .filter((x) => x.p.places[x.place].kind === "words")
            .sort((a, b) => a.p.places[a.place].from - b.p.places[b.place].from);
          const missing = here.filter((x) => x.p.places[x.place].kind === "missing");
          const named = list.find((p) => p.places.length === 0 && p.claimed === para.idx);
          const fine = proofs.get(para.idx) ?? [];
          const marks = [
            ...words.map(({ p, place }): Mark => ({ ...p.places[place], id: p.issue.id, label: String(p.n), place })),
            ...fine.map(({ p, place }): Mark => ({ ...p.spots[place], id: p.id, label: `✓${letters(p.n)}`, place })),
          ];
          const look = (m: Mark) => {
            const p = list.find((x) => x.issue.id === m.id);
            return p ? tone(p, m.place) : `w-fine ${at?.id !== m.id ? "" : at.place === m.place ? "on here" : "on"}`;
          };
          return (
            <div className="para" key={para.idx}>
              {words.map(({ p, place }) => note(p, place))}
              {fine
                .filter(({ p, place }) => place === 0 || (at?.id === p.id && at.place === place))
                .map(({ p, place }) => (
                  <ProofNote key={`${p.id} ${place}`} {...{ p, place, review, go }} on={at?.id === p.id && at.place === place} />
                ))}
              <p
                className={`${para.isHeading ? "h" : ""} ${named && at?.id === named.issue.id ? "cited" : ""}`}
                data-spot={named ? `${named.issue.id} -2` : undefined}
              >
                {marks.length === 0
                  ? para.text
                  : pieces(para.text, marks).map((x, k) =>
                      x.marks.length === 0 ? (
                        x.text
                      ) : (
                        <mark
                          key={k}
                          className={look(x.marks[0])}
                          data-spot={`${x.marks[0].id} ${x.marks[0].place}`}
                          onClick={() => go(x.marks[0].id, x.marks[0].place, false)}
                        >
                          {x.text}
                          {x.ends.map((m) => (
                            <sup key={`${m.id} ${m.place}`}>{m.label}</sup>
                          ))}
                        </mark>
                      ),
                    )}
              </p>
              {missing.map(({ p, place }) => (
                <div className="para" key={p.issue.id}>
                  {note(p, place)}
                  <button
                    className={`gap ${tone(p, place)}`}
                    data-spot={`${p.issue.id} ${place}`}
                    onClick={() => go(p.issue.id, place, false)}
                  >
                    <b>Missing here.</b> {p.issue.title}
                    <sup>{p.n}</sup>
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Note({
  p,
  place,
  on,
  review,
  w,
  go,
  toList,
  act,
  live,
}: {
  p: Placed;
  place: number;
  on: boolean;
  review: Review;
  w?: Weighed;
  go: (id: string, place: number, jump?: boolean) => void;
  toList: (id: string) => void;
  act: Act;
  live: boolean;
}) {
  const i = p.issue;
  const doc = review.result.doc;
  const state = standing(review, i, w, live);
  const closed = statusOf(review, i.id) !== "open";
  const others = p.places.map((x, k) => ({ x, k })).filter(({ k }) => k !== place);
  return (
    <aside
      data-note={`${i.id} ${place}`}
      className={`side-note w-${closed ? "closed" : (w?.weight ?? "worth")} ${on ? "on" : ""}`}
      aria-label={`Note ${p.n}`}
    >
      <button className="note-head" aria-expanded={on} onClick={() => go(i.id, place, false)}>
        <span className="no">{p.n}</span>
        <b>{i.title}</b>
      </button>
      {(on || (!closed && w?.weight !== "small")) && <p className={on ? "" : "short"}>{whyOf(i)}</p>}
      {p.invented.length > 0 && (
        <p>
          <b>The AI quoted words that are not in the contract:</b> &ldquo;{p.invented[0]}&rdquo;{" "}
          {p.claimed !== undefined && (
            <button className="link" onClick={() => go(i.id, -2)}>
              Read {where(doc.paragraphs[p.claimed]?.sectionId ?? null)}, which it names
            </button>
          )}
        </p>
      )}
      {(on || !closed) &&
        others.map(({ x, k }) => (
          <button key={k} className="link other" onClick={() => go(i.id, k)}>
            {x.kind === "missing"
              ? "Go to where it should be"
              : `Go to ${x.where}: “${short(doc.paragraphs[x.para].text.slice(x.from, x.to))}”`}
          </button>
        ))}
      {on ? (
        <div className="note-body">
          <Decision i={i} review={review} act={act} w={w} live={live} />
          <button className="link" onClick={() => toList(i.id)}>
            See it in the list
          </button>
        </div>
      ) : (
        state && <p className="state">{state}</p>
      )}
    </aside>
  );
}

const spotted = (box: HTMLElement, key: string) =>
  [...box.querySelectorAll<HTMLElement>("[data-spot]")].find((e) => e.dataset.spot === key);

// Puts the open note level with its words; the notes above it move up and the ones below move down. Without
// this (or on a narrow screen, where notes stand under their paragraph) the style sheet keeps them in order.
function align(box: HTMLElement) {
  const paper = box.querySelector<HTMLElement>(".paper");
  const notes = [...box.querySelectorAll<HTMLElement>(".paper .side-note")];
  for (const n of notes) n.style.transform = "";
  if (!paper || notes.length === 0) return;
  paper.style.minHeight = "";
  if (getComputedStyle(notes[0]).float !== "right") return;
  const zero = paper.getBoundingClientRect().top;
  const size = notes.map((n) => n.getBoundingClientRect());
  const words = notes.map((n) => spotted(box, n.dataset.note!)?.getBoundingClientRect().top ?? 0);
  const tops = level(
    words.map((t) => t - zero - 8),
    size.map((r) => r.height),
    notes.findIndex((n) => n.classList.contains("on")),
  );
  notes.forEach((n, k) => (n.style.transform = `translateY(${Math.round(tops[k] - (size[k].top - zero))}px)`));
  const end = tops.at(-1)! + size.at(-1)!.height + 24;
  if (end > paper.offsetHeight) paper.style.minHeight = `${Math.ceil(end)}px`;
}

const short = (s: string) => (s.length > 60 ? `${s.slice(0, s.lastIndexOf(" ", 58))} …` : s);
