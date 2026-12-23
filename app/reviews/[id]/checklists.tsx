"use client";
// The checklist sent back to the fund. Draft -> approved by a person -> exported and sent by a
// person -> the fund's answer recorded item by item. The app never emails anyone itself.
import { useState } from "react";
import type { FundChecklist, Review } from "@core/types";
import { GROUP_TITLE, fundAction, groupedItems, statusOf } from "@core/review/workflow";
import { where } from "@core/review/export";
import { CHECKLIST_TEXT, SEVERITY_TEXT, StatusBadge, plural, when } from "../../components/badges";
import type { Act } from "./page";

const STEPS = [
  ["draft", "Draft"],
  ["approved", "Approved"],
  ["sent", "Sent"],
  ["answered", "Answered"],
] as const;

export function Checklists({ review, act, goToFindings }: { review: Review; act: Act; goToFindings: () => void }) {
  if (review.checklists.length === 0)
    return (
      <div className="sheet empty">
        <p className="headline">No checklist yet</p>
        <p>
          On the Findings tab, choose &quot;Add to checklist&quot; on the items the fund needs to add, clarify or correct. They are grouped
          here into one message for the fund.
        </p>
        <button className="primary" onClick={goToFindings}>
          Go to findings
        </button>
      </div>
    );
  return (
    <>
      {[...review.checklists].reverse().map((c) => (
        <ChecklistCard key={c.id} c={c} review={review} act={act} />
      ))}
    </>
  );
}

function ChecklistCard({ c, review, act }: { c: FundChecklist; review: Review; act: Act }) {
  const [preview, setPreview] = useState<string | null>(null);
  const base = `/api/reviews/${review.id}/checklists/${c.id}/export`;
  const answered = Object.keys(c.responses).length;
  const at = STEPS.findIndex(([k]) => k === c.status);
  let n = 0;
  return (
    <section className="sheet">
      <div className="row">
        <h2>Checklist C-{c.number}</h2>
        <span className="muted">
          {plural(c.issueIds.length, "item")}
          {c.status !== "draft" ? `, ${answered} answered` : ""} · drafted by {c.createdBy}
          {c.approvedBy ? ` · approved by ${c.approvedBy}` : ""}
          {c.sentAt ? ` · sent ${when(c.sentAt)}` : ""}
        </span>
      </div>
      <ol className="stages">
        {STEPS.map(([k, label], i) => (
          <li key={k} className={i === at ? "on" : i < at ? "past" : ""} aria-current={i === at ? "step" : undefined}>
            <b>{label}</b>
            {i === at && <span>{CHECKLIST_TEXT[c.status]}</span>}
          </li>
        ))}
      </ol>
      <div className="row">
        {c.status === "draft" && (
          <button className="primary" onClick={() => act({ type: "approve-checklist", checklistId: c.id })}>
            Approve for sending
          </button>
        )}
        {c.status === "approved" && (
          <button className="primary" onClick={() => act({ type: "mark-sent", checklistId: c.id })}>
            Mark as sent
          </button>
        )}
        {c.status !== "draft" && (
          <>
            <button onClick={async () => setPreview(preview ? null : await (await fetch(base)).text())}>
              {preview ? "Hide email" : "Preview email"}
            </button>
            <a className="btn" href={`${base}?format=eml`}>
              Download email draft (.eml)
            </a>
            <a className="btn" href={`${base}?format=html`} target="_blank" rel="noreferrer">
              Printable checklist
            </a>
          </>
        )}
      </div>
      {c.status === "draft" && (
        <p className="small muted">
          A person must approve this checklist before it can be exported. Remove anything that should not go to the fund first. New items
          you add from the Findings tab join this draft.
        </p>
      )}
      {c.status === "approved" && (
        <p className="small muted">Send the email yourself, then mark it as sent. The app never emails anyone.</p>
      )}
      {preview && <pre className="email">{preview}</pre>}
      {groupedItems(review, c.issueIds).map((g) => (
        <div key={g.group}>
          <h3 className="group-title">{GROUP_TITLE[g.group]}</h3>
          {g.issues.map((i) => (
            <div key={i.id} className="item">
              <b>{++n}</b>
              <div>
                <b>{i.title}</b>
                <div className="small muted">
                  <b className={`sev-text-${i.severity}`}>{SEVERITY_TEXT[i.severity]}</b> ·{" "}
                  {i.evidence.map((e) => where(e.sectionId)).join(", ")}
                </div>
                <p>{fundAction(i)}</p>
              </div>
              <div className="answer">
                <Response c={c} issueId={i.id} review={review} act={act} />
              </div>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function Response({ c, issueId, review, act }: { c: FundChecklist; issueId: string; review: Review; act: Act }) {
  const [note, setNote] = useState("");
  const r = c.responses[issueId];
  if (c.status === "draft")
    return (
      <button className="small-btn" onClick={() => act({ type: "remove-from-checklist", checklistId: c.id, issueId })}>
        Remove from checklist
      </button>
    );
  if (r)
    return (
      <>
        <StatusBadge s={statusOf(review, issueId)} />
        <p>{r.note}</p>
        <p className="small muted">
          Recorded by {r.by}, {when(r.at)}
        </p>
      </>
    );
  if (c.status === "approved") return <span className="small muted">Send the checklist, then record the fund&apos;s answer here.</span>;
  return (
    <>
      <textarea
        aria-label="The fund's answer"
        placeholder="What did the fund send or say?"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="row">
        <button
          className="small-btn"
          onClick={() => act({ type: "record-response", checklistId: c.id, issueId, outcome: "resolved", note })}
        >
          Resolved by fund
        </button>
        <button
          className="small-btn"
          onClick={() => act({ type: "record-response", checklistId: c.id, issueId, outcome: "not-applicable", note })}
        >
          No change needed
        </button>
      </div>
    </>
  );
}
