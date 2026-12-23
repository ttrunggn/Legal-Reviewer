"use client";
// Detection quality, measured the Regulation-to-Eval way against hand-made answer keys:
// completeness (recall), correctness (precision), threshold preserved, label accuracy.
// The first blind run comes first: it is the only number not improved after the answers were known.
import { useEffect, useState } from "react";
import { FIRST_RUN } from "@core/eval/first-run";
import type { SampleEval } from "@server/eval/run";
import { SAMPLES } from "@server/samples";
import { useConfig } from "../components/config-note";
import { ScoreBars } from "../components/tally";

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);

const SET_TEXT: Record<SampleEval["set"], string> = {
  holdout: "Holdout sample. No longer blind: the checks were improved after seeing this document.",
  dev: "Dev sample. Optimistic: the checks were written while looking at this document.",
};
const FORMAT_TEXT: Record<SampleEval["format"], string> = { docx: "Word", pdf: "PDF" };

function aiText(r: SampleEval) {
  if (r.ai.source === "file") return "Rule checks and AI findings file (not a live model)";
  if (r.ai.status === "ok") return `Rule checks and AI layer${r.ai.model ? ` (${r.ai.model})` : ""}`;
  if (r.ai.status === "error") return `Rule checks only: the AI layer failed${r.ai.message ? ` (${r.ai.message})` : ""}`;
  return "Rule checks only";
}

// The Word and PDF copies of a sample share one card when they score the same.
function groupCopies(results: SampleEval[]) {
  const groups = new Map<string, SampleEval[]>();
  for (const r of results) {
    const s = r.score;
    const missed = s.items.filter((i) => !i.found).map((i) => i.item.id);
    const figures = [s.found, s.total, s.truePositives, s.reported, s.thresholdPreserved, s.basisAccuracy, s.severityAccuracy];
    const key = JSON.stringify([r.document, r.ai.status, figures, missed, s.falsePositives.map((f) => f.title), s.needsReview]);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()];
}

function SampleCard({ copies }: { copies: SampleEval[] }) {
  const r = copies[0];
  const missed = r.score.items.filter((i) => !i.found);
  const extra = r.score.falsePositives;
  const review = r.score.needsReview;
  const title = SAMPLES.find((s) => s.name === r.document)?.title ?? r.document;
  return (
    <section className="panel sample-score">
      <div>
        <h3>{title}</h3>
        <p className="small">{SET_TEXT[r.set]}</p>
        <p className="small muted">
          {copies.length > 1
            ? `${copies.map((c) => FORMAT_TEXT[c.format]).join(" and ")} copies, same result`
            : `${FORMAT_TEXT[r.format]} copy`}
          . {aiText(r)}.
        </p>
      </div>
      <ScoreBars found={r.score.found} total={r.score.total} real={r.score.truePositives} reported={r.score.reported} />
      <details className="more">
        <summary>
          {missed.length} missed, {extra.length} extra, label accuracy
        </summary>
        <ul>
          {missed.map((i) => (
            <li key={i.item.id}>
              <b>Missed:</b> {i.item.description}{" "}
              <span className="muted">
                ({i.item.id}, expected from {i.item.layer === "ai" ? "the AI layer" : i.item.layer === "both" ? "both layers" : "the rules"}
                )
              </span>
            </li>
          ))}
          {extra.map((f) => (
            <li key={f.id}>
              <b className="warn-text">Extra:</b> {f.title}
            </li>
          ))}
          {review.reported > 0 && (
            <li>
              <b>Needs human review (not scored):</b> {review.reported}, of which {review.matched} match a planted problem
            </li>
          )}
          <li>
            <b>On the problems found:</b> threshold preserved {pct(r.score.thresholdPreserved)}, basis label {pct(r.score.basisAccuracy)},
            severity label {pct(r.score.severityAccuracy)}
          </li>
        </ul>
        <p className="small muted">
          Answer key: <code>{r.document}</code>
        </p>
      </details>
    </section>
  );
}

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
      <h1>
        The first blind run found {FIRST_RUN.found} of {FIRST_RUN.total} planted problems
      </h1>
      <p className="lead">
        That is the number to quote. The Kestrel Bay booklet was kept aside while the checks were written, then scored once, with rule
        checks only, before any change.
      </p>
      <section className="sheet">
        <ScoreBars found={FIRST_RUN.found} total={FIRST_RUN.total} real={FIRST_RUN.real} reported={FIRST_RUN.reported} />
        <details className="more">
          <summary>What the first run missed and got wrong</summary>
          <div className="grid cols2">
            <div>
              <h3>{FIRST_RUN.total - FIRST_RUN.found} planted problems missed</h3>
              <ul>
                {FIRST_RUN.missed.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>{FIRST_RUN.reported - FIRST_RUN.real} false alarms</h3>
              <ul>
                {FIRST_RUN.falseAlarms.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className="small muted">
            These are the Word copy&apos;s figures. The PDF copy found the same 14 of 18, with 15 of 22 findings real (68%). Full record:{" "}
            <code>docs/EVALUATION-LOG.md</code>.
          </p>
        </details>
      </section>

      <h2>Today&apos;s checks, no longer blind</h2>
      <p className="lead">
        These scores are higher because the checks were improved after seeing the answers. They show that nothing has slipped back, not how
        the checks will do on a new contract.
      </p>
      <div className="row">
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
      <div className="stack">
        {data && groupCopies(data.results).map((g) => <SampleCard key={g[0].document + g[0].format} copies={g} />)}
      </div>

      <details className="more panel">
        <summary>How the scoring works, and what each figure means</summary>
        <dl className="terms">
          <dt>Answer key</dt>
          <dd>Every problem planted in a sample, with the label it should get. The checks run on the sample and are scored against it.</dd>
          <dt>Planted problems found</dt>
          <dd>Completeness, or recall: the share of planted problems the checks found.</dd>
          <dt>Findings that were real</dt>
          <dd>Correctness, or precision: the share of findings that are real planted problems.</dd>
          <dt>Threshold preserved</dt>
          <dd>When a problem involves a figure (an amount, a rate, a day count), whether the finding carries the exact figures.</dd>
          <dt>Labels</dt>
          <dd>Whether the finding got the basis (A/B/C) and severity (S1/S2/S3) the answer key expects.</dd>
          <dt>Expected from the AI layer</dt>
          <dd>These items need reading for meaning, and are expected to be missed by rule checks alone.</dd>
          <dt>Needs human review</dt>
          <dd>AI findings whose quote was not found in the document. They are listed but not scored until a person checks them.</dd>
        </dl>
      </details>
    </>
  );
}
