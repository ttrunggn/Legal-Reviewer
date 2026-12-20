"use client";
// Learning from funds: the closed loop. Fund answers are the source of truth. This page shows how
// often funds confirmed each check's findings, and re-runs the current checks on every document a
// fund has answered (the fund-answer golden set), so a change to the checks can be tested against
// real decisions before it is used.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FundEval, Precedent } from "@core/learning/precedents";

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

export default function Learning() {
  const [data, setData] = useState<{ precedents: Precedent[]; evaluation: FundEval } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/learning");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  useEffect(() => {
    let live = true;
    fetch("/api/learning")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        return j;
      })
      .then((j) => {
        if (live) setData(j);
      })
      .catch((e) => {
        if (live) setError((e as Error).message);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, []);
  const ev = data?.evaluation;
  return (
    <>
      <h1>Learning from funds</h1>
      <p className="lead">
        Every answer a fund gives on a checklist item is kept. On later reviews, similar findings show the fund&apos;s earlier answer as a
        suggestion. The same answers form a golden set built from real decisions: items the fund resolved are confirmed problems, items the
        fund said need no change are false alarms.
      </p>
      {error && <div className="error">{error}</div>}
      {data && data.precedents.length === 0 && (
        <div className="panel">
          No fund answers yet. Record the fund&apos;s answers on a sent checklist, or use <Link href="/new">Load demo round 1</Link> on the
          New review page.
        </div>
      )}
      {ev && ev.totals.answers > 0 && (
        <>
          <div className="grid cols4">
            <div className="panel">
              <div className="muted small">Fund answers recorded</div>
              <div className="stat">{ev.totals.answers}</div>
            </div>
            <div className="panel">
              <div className="muted small">Confirmed problems</div>
              <div className="stat" style={{ color: "var(--ok)" }}>
                {ev.byCheck.reduce((n, c) => n + c.confirmed, 0)}
              </div>
            </div>
            <div className="panel">
              <div className="muted small">False alarms (fund: no change needed)</div>
              <div className="stat" style={{ color: "var(--s2)" }}>
                {ev.byCheck.reduce((n, c) => n + c.rejected, 0)}
              </div>
            </div>
            <div className="panel">
              <div className="muted small">Confirmed problems still found today</div>
              <div className="stat">{pct(ev.totals.recall)}</div>
            </div>
          </div>

          <h2>How often funds confirmed each check</h2>
          <table className="panel" style={{ padding: 0 }}>
            <thead>
              <tr>
                <th>Check</th>
                <th>Confirmed by fund</th>
                <th>Fund said no change</th>
                <th>Confirmation rate</th>
              </tr>
            </thead>
            <tbody>
              {ev.byCheck.map((c) => (
                <tr key={c.ruleId}>
                  <td>
                    <code>{c.ruleId}</code>
                  </td>
                  <td>{c.confirmed}</td>
                  <td>{c.rejected}</td>
                  <td>{pct(c.confirmed / Math.max(1, c.confirmed + c.rejected))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">
            A check with a low confirmation rate raises things funds accept as written. That is where a rule should be tuned, or where the
            reviewer can rely on the earlier answer.
          </p>

          <h2>Fund-answer eval: current checks against answered documents</h2>
          <div className="row" style={{ marginBottom: 8 }}>
            <button onClick={load} disabled={busy}>
              Re-run
            </button>
            {busy && <span className="muted">Running…</span>}
            <a className="btn" href="/api/learning/goldset">
              Download as golden set (JSON)
            </a>
          </div>
          <table className="panel" style={{ padding: 0 }}>
            <thead>
              <tr>
                <th>Document</th>
                <th>Confirmed problems still found</th>
                <th>False alarms still raised</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {ev.documents.map((d) => (
                <tr key={d.reviewId}>
                  <td>
                    <Link href={`/reviews/${d.reviewId}`}>{d.fileName}</Link>
                  </td>
                  <td>
                    {d.confirmedStillFound}/{d.confirmed}
                  </td>
                  <td>
                    {d.rejectedStillRaised}/{d.rejected}
                  </td>
                  <td className="small">
                    {d.missed.map((m, n) => (
                      <div key={n} style={{ color: "var(--s1)" }}>
                        No longer found: {m.title}
                      </div>
                    ))}
                    {d.repeated.map((m, n) => (
                      <div key={n} className="muted">
                        Still raised although the fund said no change: {m.title}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">
            Use this after changing a check. Every problem a fund confirmed should still be found (a drop is a regression). False alarms the
            fund rejected should ideally stop being raised. With today&apos;s checks unchanged, both columns are full by design. AI findings
            are counted above but not re-run here.
          </p>

          <h2>Fund answers ({data!.precedents.length})</h2>
          <table className="panel" style={{ padding: 0 }}>
            <thead>
              <tr>
                <th>Finding</th>
                <th>Fund&apos;s answer</th>
                <th>Where</th>
              </tr>
            </thead>
            <tbody>
              {data!.precedents.map((p) => (
                <tr key={`${p.reviewId}-${p.issueId}`}>
                  <td>
                    <code className="small">{p.ruleId}</code> {p.title}
                  </td>
                  <td className="small">
                    <b>{p.answer.outcome === "resolved" ? "Resolved" : "No change needed"}:</b> {p.answer.note}
                  </td>
                  <td className="small">
                    {p.fileName} ({p.checklist})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
