"use client";
// Learning from funds: the closed loop. Fund answers are the source of truth. This page shows how
// often funds confirmed each check's findings, and re-runs the current checks on every document a
// fund has answered (the fund-answer golden set), so a change a person makes to the checks can be
// tested against real decisions before it is used. The app never changes its own checks.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FundEval, FundEvalByCheck, Precedent } from "@core/learning/precedents";
import { plural } from "../components/badges";
import { Tally } from "../components/tally";

interface LearningData {
  precedents: Precedent[];
  evaluation: FundEval;
  checkNames: Record<string, string>;
}
type Show = "rejected" | "confirmed" | "all";

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

function CheckRows({ checks, names }: { checks: FundEvalByCheck[]; names: Record<string, string> }) {
  return (
    <ul className="lines">
      {checks.map((c) => (
        <li key={c.ruleId}>
          <span>
            <b>{names[c.ruleId] ?? c.ruleId}</b> <code className="muted small">{c.ruleId}</code>
          </span>
          <span className="small">
            Confirmed {c.confirmed} of {c.confirmed + c.rejected} ({pct(c.confirmed / Math.max(1, c.confirmed + c.rejected))})
          </span>
          <Tally done={c.confirmed} total={c.confirmed + c.rejected} label="findings confirmed by the fund" rest="other" />
        </li>
      ))}
    </ul>
  );
}

export default function Learning() {
  const [data, setData] = useState<LearningData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [show, setShow] = useState<Show>("rejected");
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
  const names = data?.checkNames ?? {};
  const confirmed = ev?.byCheck.reduce((n, c) => n + c.confirmed, 0) ?? 0;
  const rejected = ev?.byCheck.reduce((n, c) => n + c.rejected, 0) ?? 0;
  const questioned = ev?.byCheck.filter((c) => c.rejected > 0) ?? [];
  const agreed = ev?.byCheck.filter((c) => c.rejected === 0) ?? [];
  const outcomeOf = (p: Precedent): Show => (p.answer.outcome === "resolved" ? "confirmed" : "rejected");
  const view: Show = show === "rejected" && rejected === 0 ? "all" : show;
  const answers = data?.precedents.filter((p) => view === "all" || outcomeOf(p) === view) ?? [];
  const demoOnly = !!data?.precedents.length && data.precedents.every((p) => p.answer.by.endsWith("(demo setup)"));

  return (
    <>
      <h1>
        {ev && ev.totals.answers > 0
          ? `Funds confirmed ${confirmed} of the ${ev.totals.answers} findings they answered`
          : data
            ? "No fund answers yet"
            : "Learning from funds"}
      </h1>
      <p className="lead">
        Every answer a fund gives on a checklist item is kept. When the same problem comes back from the same fund, its earlier answer is
        shown as a suggestion. The app never changes its own checks: the answers form a golden set, and a person uses it to test a change.
      </p>
      {error && <div className="error">{error}</div>}
      {!data && busy && <p className="muted">Loading…</p>}
      {data && data.precedents.length === 0 && (
        <div className="panel">
          Record the fund&apos;s answers on a sent checklist, or use <Link href="/new">Load demo round 1</Link> on the New review page.
        </div>
      )}
      {ev && ev.totals.answers > 0 && (
        <>
          <section className="sheet">
            <Tally done={confirmed} total={ev.totals.answers} label="answered findings confirmed by funds" rest="other" />
            <div className="key">
              <span className="yes">
                <b>{confirmed}</b> confirmed problems
              </span>
              <span className="other">
                <b>{rejected}</b> false alarms (the fund said no change is needed)
              </span>
            </div>
            {demoOnly && (
              <p className="small muted">These answers come from the demo round 1. They are invented, not given by a real fund.</p>
            )}
          </section>

          <h2>Fund-answer eval: today&apos;s checks on the answered documents</h2>
          <section className="panel">
            <div className="row">
              <b>{pct(ev.totals.recall)} of confirmed problems are still found today</b>
              <span className="spacer" />
              {busy && <span className="muted">Running…</span>}
              <button onClick={load} disabled={busy}>
                Re-run
              </button>
              <a className="btn" href="/api/learning/goldset">
                Download as golden set (JSON)
              </a>
            </div>
            <ul className="lines">
              {ev.documents.map((d) => (
                <li key={d.reviewId}>
                  <Link href={`/reviews/${d.reviewId}`}>{d.fileName}</Link>
                  <span>
                    Confirmed problems still found: {d.confirmedStillFound}/{d.confirmed}
                  </span>
                  <span>
                    False alarms still raised: {d.rejectedStillRaised}/{d.rejected}
                  </span>
                  {d.missed.length + d.repeated.length > 0 && (
                    <details className="more" open={d.missed.length > 0}>
                      <summary>Which ones</summary>
                      <ul>
                        {d.missed.map((m, n) => (
                          <li key={`m${n}`}>
                            <b className="sev-text-S1">No longer found:</b> {m.title}
                          </li>
                        ))}
                        {d.repeated.map((m, n) => (
                          <li key={`r${n}`}>Still raised although the fund said no change: {m.title}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
            <details className="more">
              <summary>How to read this after changing a check</summary>
              <p>
                Every problem a fund confirmed should still be found (a drop is a regression). False alarms the fund rejected should ideally
                stop being raised. With today&apos;s checks unchanged, both counts are full by design. AI findings are counted above but not
                re-run here.
              </p>
            </details>
          </section>

          <h2>How often funds confirmed each check</h2>
          <section className="panel">
            {questioned.length > 0 && (
              <>
                <p className="flush">
                  <b>{plural(questioned.length, "check")} raised something a fund accepts as written.</b>{" "}
                  <span className="muted">
                    A person can tune the rule, or the reviewer can rely on the earlier answer. The app changes neither by itself.
                  </span>
                </p>
                <CheckRows checks={questioned} names={names} />
              </>
            )}
            {agreed.length > 0 && (
              <details className="more" open={questioned.length === 0}>
                <summary>{plural(agreed.length, "check")} confirmed every time</summary>
                <CheckRows checks={agreed} names={names} />
              </details>
            )}
          </section>

          <h2>Fund answers</h2>
          <section className="panel">
            <div className="seg" role="group" aria-label="Which answers to show">
              {(
                [
                  ["rejected", `No change needed ${rejected}`],
                  ["confirmed", `Resolved ${confirmed}`],
                  ["all", `All ${data!.precedents.length}`],
                ] as [Show, string][]
              ).map(([k, label]) => (
                <button key={k} aria-pressed={view === k} onClick={() => setShow(k)}>
                  {label}
                </button>
              ))}
            </div>
            <ul className="lines answers">
              {answers.map((p) => (
                <li key={`${p.reviewId}-${p.issueId}`}>
                  <b>{p.title}</b>
                  <span>
                    <b className="fund-text">{p.answer.outcome === "resolved" ? "Resolved" : "No change needed"}:</b> {p.answer.note}
                  </span>
                  <span className="small muted">
                    {p.fileName}, {p.checklist}, <code>{p.ruleId}</code>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
