"use client";
// Only the problems: each with the exact words from the contract, why they are wrong, and a way to the same
// place in the full contract. This is also the Legal team's list. The question for the fund is already
// written; what must be settled comes first, and the small things are put together by kind.
import { useEffect, useRef } from "react";
import type { Issue, Review } from "@core/types";
import type { LegalList, Weighed } from "@core/review/legal";
import { whyOf, type Placed } from "@core/review/places";
import { statusOf } from "@core/review/workflow";
import { where } from "@core/review/export";
import type { Spot } from "./contract";
import { Decision } from "./decision";
import type { Act } from "./page";
import { Quoted } from "./quotes";

interface Shared {
  review: Review;
  act: Act;
  live: boolean;
  weights: Map<string, Weighed>;
  list: Placed[];
  show: (id: string, place: number) => void; // the same place in the full contract
  at: Spot | null;
}

export function Problems({ l, ...s }: Shared & { l: LegalList }) {
  const st = (i: Issue) => statusOf(s.review, i.id);
  // What already went to the fund, or came back answered, is not the Legal team's any more.
  const mine = (list: Issue[]) => list.filter((i) => !s.live || ["open", "on-checklist", "dismissed", "accepted"].includes(st(i)));
  const box = useRef<HTMLDivElement | null>(null);
  const { at } = s;
  useEffect(() => {
    if (!at) return;
    const lines = [...(box.current?.querySelectorAll<HTMLElement>("[data-problem]") ?? [])];
    lines.find((e) => e.dataset.problem === at.id)?.scrollIntoView?.({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when this view opens
  }, []);
  const [back, blocking, unproven, worth] = [mine(l.back.map((x) => x.issue)), mine(l.blocking), mine(l.unproven), mine(l.worth)];
  const small = l.small.map((k) => ({ ...k, issues: mine(k.issues) })).filter((k) => k.issues.length > 0);
  const away = s.live ? s.review.result.issues.filter((i) => !mine([i]).length) : [];
  const group = (name: string, note: string, list: Issue[]) =>
    list.length > 0 && (
      <section>
        <h2>
          {name} ({list.length})
        </h2>
        {s.live && note && <p>{note}</p>}
        {list.map((i) => (
          <Line key={i.id} i={i} {...s} />
        ))}
      </section>
    );

  if (s.review.result.issues.length === 0)
    return (
      <p className="lead">
        {s.review.result.ai.status === "ok" ? "Nothing to mark." : "The rules found nothing to mark."} The app can miss things, so a person
        still reads the contract.
      </p>
    );
  return (
    <div className="legal" ref={box}>
      {group("Not settled by the fund's answer", "Decide each one: ask again, or close it.", back)}
      {group("Must be settled before the online form is built", "Decide each one. The question for the fund is already written.", blocking)}
      {group("Look these up yourself", "The AI quoted words that are not in the contract, so it may be wrong.", unproven)}
      {group("Worth asking too", "These go to the fund unless you drop them.", worth)}
      {small.length > 0 && (
        <section>
          <h2>Small things, by kind</h2>
          {s.live && <p>One decision for each kind. Open one to see its lines.</p>}
          {small.map((k) => (
            <Kind key={k.key} kind={k} {...s} />
          ))}
        </section>
      )}
      {group("Already with the fund, or answered", "", away)}
    </div>
  );
}

// The words from the contract, each with a way to its place; or a plain line when there are none to quote.
function Quotes({ i, review, list, show }: { i: Issue } & Pick<Shared, "review" | "list" | "show">) {
  const p = list.find((x) => x.issue.id === i.id)!;
  const paras = review.result.doc.paragraphs;
  // A finding can quote a place twice; each place is shown once.
  return (
    <div className="q-quotes">
      {p.places.map((x, k) => (
        <blockquote key={k}>
          <button className="link at" onClick={() => show(i.id, k)}>
            {x.kind === "missing" ? "See where it should be" : `${x.where}: see it in the contract`}
          </button>
          {x.kind === "missing" ? (
            <span>Missing from the contract, so there are no words to quote.</span>
          ) : (
            <Quoted issue={i} text={paras[x.para].text} quote={quoteAt(i, x.para, paras[x.para].text.slice(x.from, x.to))} found />
          )}
        </blockquote>
      ))}
      {p.invented.map((q, k) => (
        <blockquote key={`invented ${k}`} className="invented">
          <b>Quoted by the AI. These words are not in the contract</b>
          <span className="words">&ldquo;{q}&rdquo;</span>
          {p.claimed !== undefined && (
            <button className="link at" onClick={() => show(i.id, -2)}>
              {where(paras[p.claimed]?.sectionId ?? null)}, which the AI names: see it in the contract
            </button>
          )}
        </blockquote>
      ))}
      {p.places.length === 0 && p.invented.length === 0 && (
        <blockquote>
          <span>The app could not read this part of the file, so there are no words to quote.</span>
        </blockquote>
      )}
    </div>
  );
}
// The full quote the marked words belong to.
const quoteAt = (i: Issue, para: number, words: string) =>
  i.evidence.find((e) => e.paraIdx === para && e.found !== false && e.quote.includes(words))?.quote ?? words;

function Line({ i, ...s }: Shared & { i: Issue }) {
  const n = s.list.find((x) => x.issue.id === i.id)!.n;
  const w = s.weights.get(i.id);
  const st = statusOf(s.review, i.id);
  const closed = st !== "open" && s.live;
  return (
    <article className={`q-line ${closed ? "done" : ""}`} data-problem={i.id}>
      <h3>
        <span className="no">{n}</span> {i.title}
      </h3>
      {!closed && (
        <>
          <Quotes i={i} {...s} />
          <p>
            <b>Why it is wrong:</b> {whyOf(i)}
          </p>
        </>
      )}
      <Decision i={i} review={s.review} act={s.act} w={w} live={s.live} />
    </article>
  );
}

function Kind({ kind: k, ...s }: Shared & { kind: LegalList["small"][number] }) {
  const { review, act } = s;
  const open = k.issues.filter((i) => statusOf(review, i.id) === "open");
  const asked = k.issues.filter((i) => statusOf(review, i.id) === "on-checklist").length;
  const here = k.issues.some((i) => i.id === s.at?.id);
  return (
    <div className={`q-kind ${open.length === 0 ? "done" : ""}`}>
      <details open={here || undefined}>
        <summary>
          <b>
            {k.name} ({k.issues.length})
          </b>{" "}
          <span className="muted">{k.note}</span>
        </summary>
        {k.issues.map((i) => (
          <Line key={i.id} i={i} {...s} />
        ))}
      </details>
      {!s.live ? null : open.length > 0 ? (
        <div className="row">
          <button
            className="small-btn"
            onClick={() =>
              act({ type: "set-aside", issueIds: open.map((i) => i.id), note: `Small things set aside together: ${k.name.toLowerCase()}.` })
            }
          >
            Set {open.length === 1 ? "it" : `all ${open.length}`} aside
          </button>
          <button className="small-btn" onClick={() => act({ type: "add-to-checklist", issueIds: open.map((i) => i.id) })}>
            Ask the fund about {open.length === 1 ? "it" : `all ${open.length}`}
          </button>
        </div>
      ) : (
        <p>
          <b>{asked === 0 ? "Set aside" : asked === k.issues.length ? "Will be asked" : `${asked} asked, the rest set aside`}</b>
        </p>
      )}
    </div>
  );
}
