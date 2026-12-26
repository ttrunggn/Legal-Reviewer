"use client";
// The evidence of the AI where it finds nothing wrong, shown in the full contract when somebody switches it on.
import type { Review } from "@core/types";
import { letters, type Evidence, type Proof } from "@core/review/evidence";
import { where } from "@core/review/export";
import { plural } from "../../components/badges";

type Go = (id: string, place: number, jump?: boolean) => void;

// What has no place of its own in the text: what the contract does not say, and what nobody proved or read.
export function EvidenceBox({ e, review, go }: { e: Evidence; review: Review; go: Go }) {
  const list = (name: string, note: string, items: Proof[]) =>
    items.length > 0 && (
      <details>
        <summary>
          <b>
            {name} ({items.length})
          </b>{" "}
          <span className="muted">{note}</span>
        </summary>
        <ul>
          {items.map((p) => (
            <li key={p.id}>
              <b>{p.subject}</b>
              <Why p={p} />
              {p.spots.length > 0 && (
                <button className="link" onClick={() => go(p.id, 0)}>
                  {p.verdict === "fine" ? `✓${letters(p.n)} in` : "Nearest words:"}{" "}
                  {where(review.result.doc.paragraphs[p.spots[0].para].sectionId)}
                </button>
              )}
            </li>
          ))}
        </ul>
      </details>
    );
  return (
    <section className="panel evidence">
      <p>
        <b>The AI finds {plural(e.fine.length, "thing")} fine</b>, marked ✓ in the text with the words it relied on. A person has not
        checked them.
      </p>
      {list(
        "Check these first",
        "Fine only if something is true that the contract does not say.",
        e.fine.filter((p) => p.assumes),
      )}
      {list("Not in the contract", "The contract says nothing about these. Decide whether it should.", e.silent)}
      {list("Not proven", "The AI calls these fine, but cannot show it with words from the contract.", e.unproven)}
      {e.unread.length > 0 && (
        <details>
          <summary>
            <b>Not checked by the AI ({e.unread.length})</b>{" "}
            <span className="muted">Do not take these for fine. Each says who checks it.</span>
          </summary>
          <ul>
            {e.unread.map((u) => (
              <li key={u.name}>
                <b>{u.name}</b> {u.who}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Why({ p }: { p: Proof }) {
  return (
    <>
      <p>{p.why}</p>
      {p.assumes && (
        <p className="assumes">
          <b>Takes for granted:</b> {p.assumes}
        </p>
      )}
      {p.invented.map((q) => (
        <p key={q}>
          <b>These words are not in the contract:</b> &ldquo;{q}&rdquo;
        </p>
      ))}
    </>
  );
}

export function ProofNote({ p, place, on, review, go }: { p: Proof; place: number; on: boolean; review: Review; go: Go }) {
  const paras = review.result.doc.paragraphs;
  return (
    <aside className={`side-note w-fine ${on ? "on" : ""}`} data-note={`${p.id} ${place}`} aria-label={`Found fine: ${p.subject}`}>
      <button className="note-head" aria-expanded={on} onClick={() => go(p.id, place, false)}>
        <span className="no">✓{letters(p.n)}</span>
        <b>{p.subject}</b>
      </button>
      {on ? (
        <>
          <p className="state">{p.verdict === "fine" ? "The AI finds this fine" : "The contract says nothing about it"}</p>
          <Why p={p} />
          {p.spots.map(
            (s, k) =>
              k !== place && (
                <button key={k} className="link other" onClick={() => go(p.id, k)}>
                  Also read {where(paras[s.para].sectionId)}: &ldquo;{paras[s.para].text.slice(s.from, s.to).slice(0, 60)}
                  {s.to - s.from > 60 ? " …" : ""}&rdquo;
                </button>
              ),
          )}
        </>
      ) : (
        p.assumes && (
          <p className="short">
            <b>Takes for granted:</b> {p.assumes}
          </p>
        )
      )}
    </aside>
  );
}
