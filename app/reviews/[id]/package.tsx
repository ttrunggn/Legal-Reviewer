"use client";
// The whole package: the 26 things that must be right, each with one honest status, and the signature
// for what no single section shows. An item the app did not check, or checked in part, says so.
import type { Issue, Review, ReviewSummary } from "@core/types";
import { PACKAGE_STATEMENT, isSigned, type ItemView, type SectionView } from "@core/signoff/state";
import { isResolved } from "@core/review/workflow";
import { useActor } from "../../components/actor";
import { plural, when } from "../../components/badges";
import type { Act } from "./page";
import { Signed, TYPED_NAME, TakeBack } from "./signature";

export function Package({
  review,
  summary,
  items,
  sections,
  act,
  error,
  onBack,
  openFinding,
}: {
  review: Review;
  summary: ReviewSummary;
  items: ItemView[];
  sections: SectionView[];
  act: Act;
  error: string;
  onBack: () => void;
  openFinding: (id: string) => void;
}) {
  const count = (state: ItemView["state"]) => items.filter((i) => i.state === state).length;
  const lists = [
    ["document", "Needs the whole file", "One section alone cannot show these."],
    [
      "section",
      "Checked inside each section",
      `Read by whoever signs each section. ${sections.filter(isSigned).length} of ${sections.length} are signed.`,
    ],
  ] as const;
  return (
    <>
      <div className="pane-bar">
        <button className="link only-phone" onClick={onBack}>
          ‹ Sections
        </button>
        <h2>Whole contract</h2>
      </div>
      <div className="pane-scroll">
        <div className="package">
          <p>
            {items.length} things have to be right before this becomes an online form.{" "}
            <b>
              {count("clear")} checked by the app with nothing found, {count("findings")} with problems, {count("by-person")} checked by a
              person, {count("not-checked")} not checked.
            </b>
          </p>
          {lists.map(([scope, title, hint]) => (
            <section key={scope}>
              <h3>{title}</h3>
              <p className="muted small">{hint}</p>
              <ul className="items">
                {items
                  .filter((i) => i.item.scope === scope)
                  .map((i) => (
                    <Item key={i.item.id} v={i} review={review} act={act} openFinding={openFinding} />
                  ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {summary.packageSigned !== null && <PackageSign review={review} summary={summary} act={act} error={error} />}
    </>
  );
}

function status(v: ItemView): { text: string; tone: string } {
  if (v.state === "clear") return { text: "Checked, nothing found", tone: "ok-text" };
  if (v.state === "by-person") return { text: `Checked by ${v.by.join(", ")}`, tone: "ok-text" };
  if (v.state === "not-checked")
    return v.read && v.read.signed > 0
      ? { text: `Read in ${v.read.signed} of ${plural(v.read.total, "section")}`, tone: "warn-text" }
      : { text: "Not checked", tone: "warn-text" };
  if (v.open === 0) return { text: `${plural(v.findings.length, "problem")}, all settled`, tone: "ok-text" };
  return { text: `${plural(v.open, "problem")} open`, tone: v.findings.some((i) => i.severity === "S1") ? "sev-text-S1" : "warn-text" };
}

function Item({ v, review, act, openFinding }: { v: ItemView; review: Review; act: Act; openFinding: (id: string) => void }) {
  const { item } = v;
  const s = status(v);
  const byHand = item.scope === "document" && !!v.reason;
  return (
    <li>
      <div className="name">
        <span className="muted small">{item.id}</span> <b>{item.name}</b>
        {v.findings.map((i: Issue) => (
          <button key={i.id} className="link small" onClick={() => openFinding(i.id)}>
            {i.title}
            {isResolved(review, i.id) && " (settled)"}
          </button>
        ))}
        <details className="more">
          <summary className="small">What to look for</summary>
          <p className="small">{item.look}</p>
          <p className="small">
            <b>A problem:</b> {item.problem} <b>Not a problem:</b> {item.notProblem}
          </p>
        </details>
      </div>
      <div className="small">
        <b className={s.tone}>{s.text}</b>
        {v.at && v.by.length > 0 && <span className="muted"> {when(v.at)}</span>}
        {v.reason && (
          <p className="muted">
            {v.state === "findings" && "The rest is not checked. "}
            {v.reason}
          </p>
        )}
      </div>
      <div className="do">
        {byHand && (
          <button className="small-btn" onClick={() => act({ type: "check-item", itemId: item.id })}>
            I checked this
          </button>
        )}
        {v.at && (
          <button className="link small" onClick={() => act({ type: "uncheck-item", itemId: item.id })}>
            Take back
          </button>
        )}
      </div>
    </li>
  );
}

function PackageSign({ review, summary, act, error }: { review: Review; summary: ReviewSummary; act: Act; error: string }) {
  const actor = useActor();
  const g = review.signOff.package;
  const waiting = summary.gate.filter((x) => x !== "The whole contract is not signed");
  return (
    <div className="decide">
      {error && <div className="error">{error}</div>}
      {g ? (
        <>
          <Signed signature={g} />
          <TakeBack id="package" act={act} />
        </>
      ) : (
        <div className="row sign">
          <p className="spacer">
            {waiting.length > 0 ? (
              <>
                <b>The whole contract is signed last.</b> The top of the list of sections says what is left before that.
              </>
            ) : (
              <>“{PACKAGE_STATEMENT}”</>
            )}
            <span className="small muted"> {TYPED_NAME}</span>
          </p>
          <button className="primary" disabled={waiting.length > 0} onClick={() => act({ type: "sign-package" })}>
            {actor.trim() ? `Sign the whole contract as ${actor.trim()}` : "Sign the whole contract"}
          </button>
        </div>
      )}
    </div>
  );
}
