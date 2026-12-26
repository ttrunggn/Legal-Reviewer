"use client";
// Read and sign: one list of sections with what is left to do in each, and beside it the section's text,
// its findings and the place to sign. The last row is the whole package: the 26 items and, once every
// section is signed, one signature for what no single section shows.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Issue, Review, ReviewSummary, Signature } from "@core/types";
import { questionOf, statusOf } from "@core/review/workflow";
import { leadText, type ReviewTab } from "@core/review/present";
import type { PrecedentMatch } from "@core/learning/precedents";
import { ITEMS } from "@core/signoff/items";
import { isSigned, statementFor, viewItems, viewSections, type SectionView } from "@core/signoff/state";
import { useActor } from "../../components/actor";
import { STATUS_TEXT, Sev, plural, when } from "../../components/badges";
import { Decide, useDecide } from "./decide";
import { Marked, marksByParagraph } from "./document";
import { answerText, isRepeat } from "./finding";
import { Package } from "./package";
import type { Act } from "./page";
import { Signed, TYPED_NAME, TakeBack } from "./signature";

export const PACKAGE = "package";

export function Sections({
  review,
  summary,
  precedents,
  act,
  error,
  clearError,
  selected,
  onSelect,
  goTo,
  openFinding,
}: {
  review: Review;
  summary: ReviewSummary;
  precedents: Record<string, PrecedentMatch[]>;
  act: Act;
  error: string;
  clearError: () => void;
  selected: string | null; // a section id, or PACKAGE
  onSelect: (id: string) => void;
  goTo: (tab: ReviewTab) => void;
  openFinding: (issueId: string) => void;
}) {
  const sections = useMemo(() => viewSections(review), [review]);
  const items = useMemo(() => viewItems(review, sections), [review, sections]);
  const [pane, setPane] = useState<"list" | "reader">(selected ? "reader" : "list");
  const [toast, setToast] = useState("");
  const current = selected === PACKAGE ? null : (sections.find((s) => s.id === selected) ?? sections.find((s) => s.left) ?? sections[0]);

  const open = (id: string) => {
    clearError();
    setToast("");
    onSelect(id);
    setPane("reader");
  };

  // After a signature the next section with something left to do opens by itself.
  const sign = async (s: SectionView, as: Signature["kind"]) => {
    const after = await act({ type: "sign-section", sectionId: s.id, as });
    if (!after) return;
    const now = viewSections(after);
    const at = now.findIndex((x) => x.id === s.id);
    const next = [...now.slice(at + 1), ...now.slice(0, at)].find((x) => x.left);
    setToast(
      `${s.label} ${as === "signed" ? "signed" : "marked as read"}.${next ? ` Next: ${next.label}.` : " No section is left to read."}`,
    );
    onSelect(next?.id ?? PACKAGE);
  };

  const unchecked = items.filter((i) => i.state === "not-checked").length;
  return (
    <div className="panes two" data-pane={pane === "list" ? "list" : "document"}>
      <section className="pane pane-list" aria-label="Sections">
        <div className="pane-head">
          <GateBox summary={summary} />
        </div>
        <div className="pane-scroll">
          {sections.map((s) => (
            <SectionRow key={s.id} s={s} on={s.id === current?.id} onOpen={() => open(s.id)} />
          ))}
          <button
            className={`section-row whole ${selected === PACKAGE ? "on" : ""}`}
            aria-current={selected === PACKAGE ? "true" : undefined}
            onClick={() => open(PACKAGE)}
          >
            <span className="t">Whole contract</span>
            <span className="s">{summary.packageSigned ? <b className="ok-text">Signed</b> : null}</span>
            <span className="m">
              {ITEMS.length} things to check, {unchecked > 0 ? <b className="warn-text">{unchecked} not checked yet</b> : "none left"}
            </span>
          </button>
        </div>
      </section>

      <section className="pane pane-document reader" aria-label={current ? current.label : "Whole contract"}>
        {toast && (
          <div className="said" role="status">
            {toast}
          </div>
        )}
        {current ? (
          <Reader
            key={current.id}
            s={current}
            review={review}
            precedents={precedents}
            act={act}
            error={error}
            clearError={clearError}
            sign={sign}
            onBack={() => setPane("list")}
            goToChecklist={() => goTo("checklist")}
            openFinding={openFinding}
          />
        ) : (
          <Package
            review={review}
            summary={summary}
            items={items}
            sections={sections}
            act={act}
            error={error}
            onBack={() => setPane("list")}
            openFinding={openFinding}
          />
        )}
      </section>
    </div>
  );
}

// What keeps the document from being digitized, or that it may go.
function GateBox({ summary }: { summary: ReviewSummary }) {
  const { gate, counts } = summary;
  return (
    <div className="gate">
      <p className={`headline ${gate.length > 0 ? "" : counts.conditions > 0 ? "conditional" : "ready"}`}>
        {gate.length > 0 ? "The form can't be built yet" : counts.conditions > 0 ? "Ready, with conditions" : "The form can be built"}
      </p>
      {gate.length > 0 ? (
        <ul>
          {gate.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      ) : (
        <p className="small">
          Every section is signed and nothing that stops the form is open.
          {counts.conditions > 0 &&
            ` ${plural(counts.conditions, "problem")} ${counts.conditions === 1 ? "goes" : "go"} ahead with a written condition.`}
        </p>
      )}
    </div>
  );
}

function leftToDo(s: SectionView): string {
  const parts: string[] = [];
  if (s.reread) {
    const passages = new Set(s.reread.marks.map((m) => `${m.paraIdx}|${m.words}`)).size + s.reread.removed.length;
    parts.push(s.reread.all ? "Read it in full again" : `${plural(passages, "passage")} to read again`);
  }
  if (s.undecided.length > 0) parts.push(`${plural(s.undecided.length, "problem")} to decide`);
  if (s.blocking.length > 0) parts.push(`${s.blocking.length} to settle first`);
  return parts.join(" · ") || (s.state === "read" ? "Ready to sign" : "No problem found");
}

const STATE_TEXT: Record<SectionView["state"], string> = {
  "to-read": "To read",
  changed: "Changed",
  reopened: "Open again",
  read: "Read",
  signed: "Signed",
  kept: "Kept",
};

function SectionRow({ s, on, onOpen }: { s: SectionView; on: boolean; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (on) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [on]);
  const done = isSigned(s);
  return (
    <button
      ref={ref}
      className={`section-row ${on ? "on" : ""} ${done ? "done" : ""}`}
      aria-current={on ? "true" : undefined}
      onClick={onOpen}
    >
      <span className="t">
        {s.label}
        {s.title && <span className="muted"> {s.title}</span>}
      </span>
      <span className="s">
        <b className={done ? "ok-text" : s.state === "read" ? "fund-text" : s.state === "to-read" ? "" : "warn-text"}>
          {STATE_TEXT[s.state]}
        </b>
      </span>
      <span className="m">
        {done ? (
          `${s.signature!.by}${s.state === "kept" ? ", in the version before" : ""}`
        ) : s.state === "read" && !s.left ? (
          `Waiting: ${plural(s.blocking.length, "problem")} to settle`
        ) : (
          <span className={s.blocking.length > 0 ? "sev-text-S1" : ""}>{leftToDo(s)}</span>
        )}
      </span>
    </button>
  );
}

function Reader({
  s,
  review,
  precedents,
  act,
  error,
  clearError,
  sign,
  onBack,
  goToChecklist,
  openFinding,
}: {
  s: SectionView;
  review: Review;
  precedents: Record<string, PrecedentMatch[]>;
  act: Act;
  error: string;
  clearError: () => void;
  sign: (s: SectionView, as: Signature["kind"]) => void;
  onBack: () => void;
  goToChecklist: () => void;
  openFinding: (id: string) => void;
}) {
  const doc = review.result.doc;
  const part = !!s.reread && !s.reread.all; // only the changed and affected sentences have to be read
  const [whole, setWhole] = useState(false);
  const [active, setActive] = useState<string | null>(null); // the finding being looked at
  const [busy, setBusy] = useState<string | null>(null); // the finding an error message belongs to
  const marks = useMemo(() => marksByParagraph(review, active ?? undefined), [review, active]);
  const text = useRef<HTMLDivElement | null>(null);
  const paragraphs = doc.paragraphs.slice(s.from, s.to);
  const changed = new Set((s.reread?.marks ?? []).filter((m) => m.changed).map((m) => m.paraIdx));

  const show = (i: Issue) => {
    setActive(i.id);
    const at = i.evidence.find((e) => e.paraIdx >= s.from && e.paraIdx < s.to)?.paraIdx;
    if (part && !whole) setWhole(true);
    requestAnimationFrame(() =>
      text.current?.querySelector(`[data-para="${at}"]`)?.scrollIntoView?.({ block: "center", behavior: "smooth" }),
    );
  };

  return (
    <>
      <div className="pane-bar">
        <button className="link only-phone" onClick={onBack}>
          ‹ Sections
        </button>
        <h2>
          {s.label}
          {s.title && <span> {s.title}</span>}
        </h2>
        <span className="spacer" />
        {part ? (
          <div className="seg">
            <button aria-pressed={!whole} onClick={() => setWhole(false)}>
              What changed
            </button>
            <button aria-pressed={whole} onClick={() => setWhole(true)}>
              Whole section
            </button>
          </div>
        ) : (
          <span className="small muted">{plural(s.words, "word")}</span>
        )}
      </div>
      <div className="pane-scroll reading">
        <div className="doc" ref={text}>
          {s.reread && (
            <div className="why">
              <b>
                {s.state === "reopened"
                  ? "Open again after it was signed."
                  : s.reread.all
                    ? `${s.reread.by} read this section in the version before. Read it in full again.`
                    : `${s.reread.by} read this section in the version before. Read the passages below, not the rest.`}
              </b>
              {s.reread.reasons.map((r) => (
                <span key={r}> {r}</span>
              ))}
            </div>
          )}
          {part && !whole ? (
            <Passages s={s} review={review} />
          ) : (
            paragraphs.map((p) => (
              <p key={p.idx} data-para={p.idx} className={`${p.isHeading ? "h" : ""} ${changed.has(p.idx) ? "changed" : ""}`}>
                <Marked text={p.text} marks={marks.get(p.idx) ?? []} currentId={active ?? undefined} onOpen={(id) => setActive(id)} />
              </p>
            ))
          )}
        </div>
        <div className="beside">
          {s.findings.length === 0 ? (
            <p className="muted">The app found nothing in this section.</p>
          ) : (
            s.findings.map((i) => (
              <Card
                key={i.id}
                issue={i}
                review={review}
                earlier={precedents[i.id]?.[0]}
                on={i.id === active}
                error={busy === i.id ? error : ""}
                clearError={clearError}
                onShow={() => show(i)}
                onDetails={() => openFinding(i.id)}
                decide={async (a) => {
                  setBusy(i.id);
                  return !!(await act(a));
                }}
                goToChecklist={goToChecklist}
              />
            ))
          )}
          {!isSigned(s) && (
            <div className="read-for small">
              <b>Read for these yourself.</b> The rules do not check them, or only in part.
              <ul>
                {ITEMS.filter((x) => x.scope === "section" && x.covers !== "all").map((x) => (
                  <li key={x.id} title={x.look}>
                    {x.name}. <span className="muted">{x.gap}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <SignBar s={s} act={act} sign={sign} error={busy ? "" : error} before={() => setBusy(null)} />
    </>
  );
}

// Only what has to be read again: new sentences, sentences that depend on something new, and what is gone.
function Passages({ s, review }: { s: SectionView; review: Review }) {
  const r = s.reread!;
  const byPara = new Map<number, typeof r.marks>();
  for (const m of r.marks) byPara.set(m.paraIdx, [...(byPara.get(m.paraIdx) ?? []), m]);
  return (
    <>
      {[...byPara].map(([idx, list]) => {
        const text = review.result.doc.paragraphs[idx].text;
        const number = text.match(/^(?:\d+(?:\.\d+)*\.?|\([a-zA-Z0-9]{1,4}\))(?=\s)/)?.[0];
        const sentences = Array.from(new Set(list.map((m) => m.words ?? text)));
        return (
          <div key={idx} className={`passage ${list.some((m) => m.changed) ? "changed" : ""}`}>
            <span className="tag">{Array.from(new Set(list.map((m) => m.why))).join(". ")}</span>
            <p>
              {number && !sentences.some((x) => x.startsWith(number)) && <span className="muted">{number} … </span>}
              {sentences.join(" … ")}
            </p>
          </div>
        );
      })}
      {r.removed.map((x) => (
        <div key={x} className="passage">
          <span className="tag">Removed</span>
          <p>
            <del>{x}</del>
          </p>
        </div>
      ))}
    </>
  );
}

function Card({
  issue: i,
  review,
  earlier,
  on,
  error,
  clearError,
  onShow,
  onDetails,
  decide,
  goToChecklist,
}: {
  issue: Issue;
  review: Review;
  earlier?: PrecedentMatch;
  on: boolean;
  error: string;
  clearError: () => void;
  onShow: () => void;
  onDetails: () => void;
  decide: React.ComponentProps<typeof Decide>["decide"];
  goToChecklist: () => void;
}) {
  const form = useDecide(clearError);
  const decision = review.decisions[i.id];
  const st = statusOf(review, i.id);
  return (
    <article className={`card ${on ? "on" : ""} ${st === "open" ? "" : "decided"}`}>
      <Sev s={i.severity} />
      <h3>{i.title}</h3>
      {st === "open" && earlier && (
        <p className={`before small ${isRepeat(earlier) ? "recurring" : ""}`}>
          Asked before ({earlier.checklist}): {answerText(earlier)}
        </p>
      )}
      {st === "open" ? (
        <p>{leadText(i, questionOf(review, i))}</p>
      ) : (
        <p>
          <b>{STATUS_TEXT[st]}</b> by {decision?.by}
          {decision?.note && <>: {decision.note}</>}
        </p>
      )}
      <p className="small">
        <button className="link" onClick={onShow}>
          Show in the text
        </button>{" "}
        <button className="link" onClick={onDetails}>
          Details
        </button>
      </p>
      <Decide issue={i} review={review} form={form} error={error} decide={decide} goToChecklist={goToChecklist} />
    </article>
  );
}

function SignBar({
  s,
  act,
  sign,
  error,
  before,
}: {
  s: SectionView;
  act: Act;
  sign: (s: SectionView, as: Signature["kind"]) => void;
  error: string;
  before: () => void;
}) {
  const actor = useActor();
  const g = s.signature;
  if (isSigned(s) && g)
    return (
      <div className="decide">
        {error && <div className="error">{error}</div>}
        <Signed signature={g} />
        <TakeBack id={s.id} act={act} />
      </div>
    );
  const blocked = s.blocking.length > 0;
  const read = s.state === "read";
  return (
    <div className="decide">
      {error && <div className="error">{error}</div>}
      {read && g && (
        <p>
          <b>Read by {g.by}</b>, {when(g.at)}.{" "}
          {blocked ? "It can be signed once the problem is settled." : "Nothing blocks it any more, so it can be signed now."}
        </p>
      )}
      {!(read && blocked) && (
        <div className="row sign">
          <p className="spacer">
            {blocked ? (
              <>
                <b>{plural(s.blocking.length, "problem")} to settle, so this section cannot be signed yet.</b> Mark it as read, and you will
                only read what changes when the corrected file comes.
              </>
            ) : (
              <>“{statementFor(s, "signed")}”</>
            )}
            <span className="small muted"> {TYPED_NAME}</span>
          </p>
          <button
            className="primary"
            title={blocked ? statementFor(s, "read") : undefined}
            onClick={() => {
              before();
              sign(s, blocked ? "read" : "signed");
            }}
          >
            {blocked ? "Mark as read" : actor.trim() ? `Sign as ${actor.trim()}` : "Sign"}
          </button>
        </div>
      )}
    </div>
  );
}
