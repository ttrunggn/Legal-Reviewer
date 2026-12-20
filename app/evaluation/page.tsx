"use client";
// Detection quality, measured the Regulation-to-Eval way against hand-made answer keys:
// completeness (recall), correctness (precision), threshold preserved, label accuracy.
import { useEffect, useState } from "react";
import type { SampleEval } from "@server/eval/run";
import { useConfig } from "../components/config-note";

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

export default function Evaluation() {
  const cfg = useConfig();
  const [data, setData] = useState<{ results: SampleEval[]; ai: boolean } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const run = async (ai: boolean) => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/evaluate${ai ? "?ai=1" : ""}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setData(j);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  // First load: rule checks only (no API cost).
  useEffect(() => {
    let live = true;
    fetch("/api/evaluate")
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

  return (
    <>
      <h1>Detection quality</h1>
      <p className="lead">
        Each sample document has an answer key: every problem planted in it, with the label it should get. The checks run on the sample and
        are scored against the key. The <b>dev</b> sample was used while writing the checks (optimistic). The <b>holdout</b> sample was kept
        aside and scored once, blind, before any change.
      </p>
      <div className="panel">
        <b>Honest first number (holdout, blind, rule checks only):</b> found 14 of 18 planted problems (78%); 15 of 20 findings were real
        (75%). Later numbers are higher (now 17 of 18 with the investor path simulation), but they are no longer blind: the checks were
        improved after seeing this document. Details in <code>docs/EVALUATION-LOG.md</code>.
      </div>
      <div className="row" style={{ margin: "10px 0" }}>
        <button onClick={() => run(false)} disabled={busy}>
          Re-run rule checks
        </button>
        <button
          onClick={() => run(true)}
          disabled={busy || !cfg?.ai}
          title={cfg?.ai ? `Uses ${cfg.aiProvider} (${cfg.aiModel})` : "No AI key set"}
        >
          {cfg?.aiSimulated ? "Run with AI findings file (not a live model)" : `Run with AI layer${cfg?.ai ? "" : " (no key)"}`}
        </button>
        {busy && <span className="muted">Running…</span>}
      </div>
      {error && <div className="error">{error}</div>}
      {data?.results.some((r) => r.ai.source === "file") && (
        <div className="note simulated">
          These scores include AI findings read from a findings file written in advance, not from a live model. They show how the AI layer
          and its safeguards fit into the review; they are not a measurement of gpt-6.2-sol or of any other model.
        </div>
      )}
      {data && (
        <table className="panel" style={{ padding: 0 }}>
          <thead>
            <tr>
              <th>Sample</th>
              <th>Completeness (recall)</th>
              <th>Correctness (precision)</th>
              <th>Threshold preserved</th>
              <th>Basis label</th>
              <th>Severity label</th>
              <th>Missed</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((r) => (
              <tr key={r.document + r.format}>
                <td>
                  <b>{r.document}</b>
                  <div className="small muted">
                    {r.set} · {r.format} · AI {r.ai.status}
                    {r.ai.source === "file" ? " (findings file)" : ""}
                  </div>
                </td>
                <td>
                  {r.score.found}/{r.score.total} = {pct(r.score.recall)}
                </td>
                <td>
                  {r.score.truePositives}/{r.score.reported} = {pct(r.score.precision)}
                </td>
                <td>{pct(r.score.thresholdPreserved)}</td>
                <td>{pct(r.score.basisAccuracy)}</td>
                <td>{pct(r.score.severityAccuracy)}</td>
                <td className="small">
                  {r.score.items
                    .filter((i) => !i.found)
                    .map((i) => (
                      <div key={i.item.id}>
                        {i.item.id} <span className="muted">[{i.item.layer}]</span> {i.item.description}
                      </div>
                    ))}
                  {r.score.falsePositives.map((f) => (
                    <div key={f.id} style={{ color: "var(--s2)" }}>
                      Extra: {f.title}
                    </div>
                  ))}
                  {r.score.needsReview.reported > 0 && (
                    <div className="muted">
                      Needs human review (not scored): {r.score.needsReview.reported}, of which {r.score.needsReview.matched} match a
                      planted problem
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="panel small">
        <b>What the metrics mean.</b> Completeness: share of planted problems found. Correctness: share of findings that are real planted
        problems. Threshold preserved: when a problem involves a figure (an amount, a rate, a day count), whether the finding carries the
        exact figures. Labels: whether the finding got the basis (A/B/C) and severity (S1/S2/S3) the answer key expects. Items marked [ai]
        need the AI layer and are expected to be missed by rule checks alone. AI findings marked &quot;needs human review&quot; (quote not
        found in the document) are listed but not scored until a person checks them.
      </div>
    </>
  );
}
