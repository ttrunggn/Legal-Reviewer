"use client";
// The work screen: the list of findings, the chosen finding with its two decisions, and the
// document at the clause it cites. After a decision the next finding opens by itself. On a laptop
// the finding and the document share one column; on a phone one of the three shows at a time.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Issue, Review, ReviewSummary, Severity } from "@core/types";
import { needsHumanReview, statusOf, type ReviewAction } from "@core/review/workflow";
import { nextStep, type ReviewTab } from "@core/review/present";
import { where } from "@core/review/export";
import type { PrecedentMatch } from "@core/learning/precedents";
import { SEVERITY_GROUP, STATUS_TEXT } from "../../components/badges";
import { DocumentPane } from "./document";
import { FindingDetail } from "./finding";
import type { Act } from "./page";

const SEVERITIES: Severity[] = ["S1", "S2", "S3"];
type Pane = "list" | "finding" | "document";

export function Findings({
  review,
  summary,
  precedents,
  act,
  error,
  clearError,
  selected,
  onSelect,
  goTo,
}: {
  review: Review;
  summary: ReviewSummary;
  precedents: Record<string, PrecedentMatch[]>;
  act: Act;
  error: string;
  clearError: () => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  goTo: (tab: ReviewTab | "main") => void;
}) {
  const issues = review.result.issues;
  const [status, setStatus] = useState<"open" | "done" | "all">(summary.counts.undecided > 0 ? "open" : "all");
  const [sev, setSev] = useState("all");
  const [basis, setBasis] = useState("all");
  const [source, setSource] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [place, setPlace] = useState(0); // which of the finding's quotes the document shows
  const [pane, setPane] = useState<Pane>("list");
  const [toast, setToast] = useState<{ text: string; issueId: string; undo: ReviewAction } | null>(null);
  const detail = useRef<HTMLElement | null>(null);

  const shown = useMemo(
    () =>
      issues.filter((i) => {
        const open = statusOf(review, i.id) === "open";
        return (
          (status === "all" || (status === "open") === open) &&
          (sev === "all" || i.severity === sev) &&
          (basis === "all" || i.basis === basis) &&
          (source === "all" ||
            (source === "review" ? needsHumanReview(review, i) : source === "earlier" ? !!precedents[i.id]?.length : i.layer === source))
        );
      }),
    [issues, review, precedents, status, sev, basis, source],
  );
  const current = shown.find((i) => i.id === selected) ?? shown[0] ?? null;
  const at = current ? shown.indexOf(current) : -1;
  const canPick = (i: Issue) => statusOf(review, i.id) === "open" && !needsHumanReview(review, i);
  const chosen = issues.filter((i) => picked.has(i.id) && canPick(i));

  const select = (id: string | null, toPlace = 0) => {
    clearError();
    onSelect(id);
    setPlace(toPlace);
  };
  const open = (id: string, toPlace = 0) => {
    select(id, toPlace);
    setPane("finding");
  };
  const step = (by: number) => {
    const next = shown[at + by];
    if (next) select(next.id);
  };

  // J and K move through the list, as in most review tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === "j") step(1);
      if (e.key === "k") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Applies a decision, then opens the next finding in the list.
  const decide = async (i: Issue, action: ReviewAction) => {
    const next = shown[shown.indexOf(i) + 1] ?? shown[shown.indexOf(i) - 1] ?? null;
    const after = await act(action);
    if (!after) return false;
    if (action.type === "add-to-checklist" || action.type === "dismiss") {
      const checklistId = after.decisions[i.id]?.checklistId;
      setToast({
        text: action.type === "dismiss" ? "Closed: not a problem." : "This will be asked.",
        issueId: i.id,
        undo:
          action.type === "dismiss"
            ? { type: "reopen", issueId: i.id }
            : { type: "remove-from-checklist", checklistId: checklistId!, issueId: i.id },
      });
      onSelect(next?.id ?? null);
      setPlace(0);
      if (!next) setPane("list");
      detail.current?.focus({ preventScroll: true });
    } else setToast(null);
    return true;
  };
  const undo = async () => {
    if (!toast) return;
    const { issueId, undo: action } = toast;
    setToast(null);
    if (await act(action)) open(issueId);
  };

  const toggle = (ids: string[], on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      for (const id of ids)
        if (on) n.add(id);
        else n.delete(id);
      return n;
    });
  const addPicked = async () => {
    if (await act({ type: "add-to-checklist", issueIds: chosen.map((i) => i.id) })) {
      setPicked(new Set());
      goTo("checklist");
    }
  };

  const filtersOn = [sev, basis, source].filter((x) => x !== "all").length;
  const earlier = issues.filter((i) => statusOf(review, i.id) === "open" && precedents[i.id]?.length).length;
  const then = nextStep(summary);

  return (
    <div className="panes" data-pane={pane}>
      <section className="pane pane-list" aria-label="List of findings">
        <div className="pane-head">
          <div className="row">
            <div className="seg">
              {(
                [
                  ["open", `To decide ${summary.counts.undecided}`],
                  ["done", `Decided ${summary.counts.total - summary.counts.undecided}`],
                  ["all", "All"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>
                  {label}
                </button>
              ))}
            </div>
            <span className="spacer" />
            <button className="link" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
              {showFilters ? "Hide filters" : "Filter"}
              {filtersOn > 0 && ` (${filtersOn})`}
            </button>
          </div>
          {showFilters && (
            <div className="filters">
              <select aria-label="Severity" value={sev} onChange={(e) => setSev(e.target.value)}>
                <option value="all">Any importance</option>
                <option value="S1">Must be settled first</option>
                <option value="S2">Settle it or add a condition</option>
                <option value="S3">Small note</option>
              </select>
              <select aria-label="Basis" value={basis} onChange={(e) => setBasis(e.target.value)}>
                <option value="all">Any basis</option>
                <option value="A">Plain from the text</option>
                <option value="B">Depends on intent</option>
                <option value="C">Early warning</option>
              </select>
              <select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="all">Found by anyone</option>
                <option value="rule">Found by the rules</option>
                <option value="ai">Found by the AI</option>
                <option value="review">Words not in the contract</option>
                <option value="earlier">Answered before</option>
              </select>
            </div>
          )}
          {earlier > 0 && source !== "earlier" && (
            <button
              className="earlier-line"
              onClick={() => {
                setSource("earlier");
                setStatus("open");
                setShowFilters(true);
              }}
            >
              {earlier} {earlier === 1 ? "problem looks" : "problems look"} like ones this fund has answered before
            </button>
          )}
          <div className="row small">
            <span className="muted">{shown.length} shown</span>
            <span className="spacer" />
            {shown.some(canPick) && (
              <button
                className="link"
                onClick={() =>
                  toggle(
                    shown.filter(canPick).map((i) => i.id),
                    true,
                  )
                }
              >
                Select all shown
              </button>
            )}
          </div>
        </div>
        <div className="pane-scroll">
          {shown.length === 0 &&
            (status === "open" && summary.counts.undecided === 0 ? (
              <div className="empty">
                {summary.aiUnread ? (
                  <p className="headline unread">
                    Every problem so far is decided, but{" "}
                    {summary.aiUnread === "running" ? "the AI is still reading" : "the AI has not read this"}.
                  </p>
                ) : (
                  <p className="headline ready">Every problem is decided.</p>
                )}
                {then.tab !== "findings" && (
                  <button className="primary" onClick={() => goTo(then.tab)}>
                    {then.label}
                  </button>
                )}
              </div>
            ) : (
              <div className="empty muted">Nothing matches these filters.</div>
            ))}
          {SEVERITIES.map((s) => {
            const list = shown.filter((i) => i.severity === s);
            if (list.length === 0) return null;
            const pickable = list.filter(canPick).map((i) => i.id);
            return (
              <div key={s}>
                <div className={`list-group sev-text-${s}`}>
                  {pickable.length > 0 && (
                    <input
                      type="checkbox"
                      aria-label={`Select all: ${SEVERITY_GROUP[s]}`}
                      checked={pickable.every((id) => picked.has(id))}
                      onChange={(e) => toggle(pickable, e.target.checked)}
                    />
                  )}
                  <span>{SEVERITY_GROUP[s]}</span>
                  <span className="spacer" />
                  <span>{list.length}</span>
                </div>
                {s === "S1" && summary.counts.openS1 > 0 && (
                  <p className="list-hint">Settled when the fund answers it, or when a person writes why it is not a problem.</p>
                )}
                {list.map((i) => (
                  <Row
                    key={i.id}
                    issue={i}
                    review={review}
                    precedents={precedents[i.id] ?? []}
                    on={i.id === current?.id}
                    pickable={canPick(i)}
                    picked={picked.has(i.id)}
                    onPick={(on) => toggle([i.id], on)}
                    onOpen={() => open(i.id)}
                  />
                ))}
              </div>
            );
          })}
        </div>
        {chosen.length > 0 && (
          <div className="bulk">
            <button className="link" onClick={() => setPicked(new Set())}>
              Clear
            </button>
            <span className="spacer" />
            <button onClick={addPicked}>Ask the fund about the selected ({chosen.length})</button>
          </div>
        )}
      </section>

      <section className="pane pane-finding" aria-label="Finding" tabIndex={-1} ref={detail}>
        {current ? (
          <>
            <div className="pane-bar">
              <button className="link only-phone" onClick={() => setPane("list")}>
                ‹ List
              </button>
              <button className="small-btn only-narrow" onClick={() => setPane("document")}>
                See it in the contract
              </button>
              <span className="spacer" />
              <button className="small-btn" disabled={at <= 0} onClick={() => step(-1)} aria-label="Previous finding" title="Previous (K)">
                ↑
              </button>
              <span className="small">
                {at + 1} of {shown.length}
              </span>
              <button
                className="small-btn"
                disabled={at >= shown.length - 1}
                onClick={() => step(1)}
                aria-label="Next problem"
                title="Next (J)"
              >
                ↓
              </button>
            </div>
            <FindingDetail
              key={current.id}
              issue={current}
              review={review}
              precedents={precedents[current.id] ?? []}
              error={error}
              clearError={clearError}
              place={place}
              onPlace={(n) => {
                setPlace(n);
                // On a narrow screen the document is not beside the finding, so go to it.
                setPane("document");
              }}
              decide={(a) => decide(current, a)}
              goToChecklist={() => goTo("checklist")}
            />
          </>
        ) : (
          <div className="empty muted">Pick a problem from the list.</div>
        )}
      </section>

      <DocumentPane
        review={review}
        current={current}
        place={place}
        visible={pane}
        onPlace={setPlace}
        onBack={() => setPane("finding")}
        onOpen={(id, n) => {
          if (!shown.some((i) => i.id === id)) {
            setStatus("all");
            setSev("all");
            setBasis("all");
            setSource("all");
          }
          open(id, n);
        }}
      />

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          <button className="link" onClick={undo}>
            Undo
          </button>
          <button className="link" onClick={() => setToast(null)} aria-label="Close this message">
            ×
          </button>
        </div>
      )}
    </div>
  );
}

function Row({
  issue: i,
  review,
  precedents,
  on,
  pickable,
  picked,
  onPick,
  onOpen,
}: {
  issue: Issue;
  review: Review;
  precedents: PrecedentMatch[];
  on: boolean;
  pickable: boolean;
  picked: boolean;
  onPick: (on: boolean) => void;
  onOpen: () => void;
}) {
  const st = statusOf(review, i.id);
  const again = precedents.some((p) => p.sameDocument && !p.newPlace && p.answer.outcome === "resolved");
  const similar = precedents.every((p) => p.newPlace);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (on) ref.current?.scrollIntoView({ block: "nearest" });
  }, [on]);
  return (
    <div ref={ref} className={`finding-row ${on ? "on" : ""}`}>
      {pickable ? (
        <input type="checkbox" checked={picked} onChange={(e) => onPick(e.target.checked)} aria-label={`Select: ${i.title}`} />
      ) : (
        <span className="no-check" />
      )}
      <button onClick={onOpen} aria-current={on ? "true" : undefined}>
        <span className="t">{i.title}</span>
        <span className="m">
          {Array.from(new Set(i.evidence.map((e) => where(e.sectionId)))).join(", ")}
          {i.layer === "ai" && <> · AI</>}
          {st !== "open" && <b> · {STATUS_TEXT[st]}</b>}
          {i.needsReview && (
            <b className="warn-text"> · {needsHumanReview(review, i) ? "Words not in the contract" : "Checked by a person"}</b>
          )}
          {st === "open" && precedents.length > 0 && (
            <b className={again ? "sev-text-S1" : "fund-text"}>
              {" "}
              · {again ? "Said resolved, still here" : similar ? "Similar to one answered before" : "Answered before"}
            </b>
          )}
        </span>
      </button>
    </div>
  );
}
