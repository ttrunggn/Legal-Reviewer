"use client";
// Screen 4: the checklist sent back to the fund. Draft -> approved by a person -> exported and sent
// by a person -> the fund's answer recorded item by item. The app never emails anyone itself.
import { useState } from "react";
import type { FundChecklist, Review } from "@core/types";
import { GROUP_TITLE, fundAction, groupedItems, statusOf } from "@core/review/workflow";
import { where } from "@core/review/export";
import { Sev, StatusBadge } from "../../components/badges";
import type { Act } from "./page";

const C_STATUS = {
  draft: "Draft (not approved)",
  approved: "Approved, ready to send",
  sent: "Sent, waiting for the fund",
  answered: "All items answered",
} as const;

export function Checklists({ review, act }: { review: Review; act: Act }) {
  if (review.checklists.length === 0)
    return (
      <div className="panel muted">
        No checklist yet. On the Findings tab, choose &quot;Add to checklist&quot; on the items the fund needs to add, clarify or correct.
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
  let n = 0;
  return (
    <div className="panel">
      <div className="row">
        <h3 style={{ margin: 0 }}>Checklist C-{c.number}</h3>
        <span className="badge basis">{C_STATUS[c.status]}</span>
        <span className="small muted">
          {c.issueIds.length} item(s){c.status !== "draft" ? `, ${answered} answered` : ""} · drafted by {c.createdBy}
          {c.approvedBy ? ` · approved by ${c.approvedBy}` : ""}
          {c.sentAt ? ` · sent ${new Date(c.sentAt).toLocaleString()}` : ""}
        </span>
        <span className="spacer" />
        {c.status === "draft" && (
          <button className="primary" onClick={() => act({ type: "approve-checklist", checklistId: c.id })}>
            Approve for sending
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
        {c.status === "approved" && (
          <button className="primary" onClick={() => act({ type: "mark-sent", checklistId: c.id })}>
            Mark as sent
          </button>
        )}
      </div>
      {c.status === "draft" && (
        <p className="small muted">
          A person must approve this checklist before it can be exported. Remove anything that should not go to the fund first. New items
          you add from the Findings tab join this draft.
        </p>
      )}
      {preview && <pre className="email">{preview}</pre>}
      {groupedItems(review, c.issueIds).map((g) => (
        <div key={g.group}>
          <div className="group-title">{GROUP_TITLE[g.group]}</div>
          <table>
            <thead>
              <tr>
                <th style={{ width: 34 }}>#</th>
                <th style={{ width: 50 }}>Sev</th>
                <th>Item and what we need</th>
                <th style={{ width: 330 }}>Fund&apos;s answer</th>
              </tr>
            </thead>
            <tbody>
              {g.issues.map((i) => (
                <tr key={i.id}>
                  <td>{++n}</td>
                  <td>
                    <Sev s={i.severity} />
                  </td>
                  <td>
                    <b>{i.title}</b>
                    <div className="small muted">{i.evidence.map((e) => where(e.sectionId)).join(", ")}</div>
                    <div className="small">{fundAction(i)}</div>
                  </td>
                  <td>
                    <Response c={c} issueId={i.id} review={review} act={act} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Response({ c, issueId, review, act }: { c: FundChecklist; issueId: string; review: Review; act: Act }) {
  const [note, setNote] = useState("");
  const r = c.responses[issueId];
  if (c.status === "draft")
    return <button onClick={() => act({ type: "remove-from-checklist", checklistId: c.id, issueId })}>Remove from checklist</button>;
  if (r)
    return (
      <div className="small">
        <StatusBadge s={statusOf(review, issueId)} /> {r.note}
        <div className="muted">
          recorded by {r.by}, {new Date(r.at).toLocaleString()}
        </div>
      </div>
    );
  if (c.status === "approved") return <span className="small muted">Send the checklist, then record the fund&apos;s answer here.</span>;
  return (
    <div>
      <textarea placeholder="What did the fund send or say?" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="row">
        <button onClick={() => act({ type: "record-response", checklistId: c.id, issueId, outcome: "resolved", note })}>
          Resolved by fund
        </button>
        <button onClick={() => act({ type: "record-response", checklistId: c.id, issueId, outcome: "not-applicable", note })}>
          No change needed
        </button>
      </div>
    </div>
  );
}
