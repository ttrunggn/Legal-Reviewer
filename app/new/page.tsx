"use client";
// Screen 1: upload a contract (or pick a sample) and run the checks.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SAMPLES } from "@server/samples";
import { getActor, useActor } from "../components/actor";
import { AiNote, StorageNote, useConfig } from "../components/config-note";

// The revised booklet belongs to the closed-loop demo, where it is the second step.
const ROUND_2 = "round 2";

export default function NewReview() {
  const router = useRouter();
  const actor = useActor();
  const cfg = useConfig();
  const [file, setFile] = useState<File | null>(null);
  const [useAi, setUseAi] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function start(extra: Record<string, string>) {
    setError("");
    const who = getActor().trim();
    if (!who) {
      setError("Enter your name in the Reviewer box at the top first. Every review records who started it.");
      return;
    }
    const form = new FormData();
    form.set("actor", who);
    form.set("ai", String(useAi && !!cfg?.ai));
    for (const [k, v] of Object.entries(extra)) form.set(k, v);
    if (!extra.sample && file) form.set("file", file);
    setBusy(
      useAi && cfg?.ai
        ? "Reading the document and running rule and AI checks. Long documents can take a minute or two."
        : "Reading the document and running the checks.",
    );
    try {
      const r = await fetch("/api/reviews", { method: "POST", body: form });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      router.push(`/reviews/${j.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }

  const loadDemo = async () => {
    setError("");
    const who = getActor().trim();
    if (!who) {
      setError("Enter your name in the Reviewer box at the top first. Every review records who started it.");
      return;
    }
    setBusy("Loading round 1 with the fund's answers.");
    const r = await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: who }),
    });
    const j = await r.json();
    if (!r.ok) {
      setError(j.error);
      setBusy("");
      return;
    }
    router.push(`/reviews/${j.id}`);
  };

  const sampleRow = (s: (typeof SAMPLES)[number]) => (
    <li key={s.name}>
      <div>
        <h3>{s.title}</h3>
        <p className="small muted">
          Invented sample ({s.role} set). {s.blurb}
        </p>
      </div>
      <div>
        <div className="row">
          <button disabled={!!busy} onClick={() => start({ sample: s.name, format: "docx" })}>
            Review Word copy
          </button>
          <button disabled={!!busy} onClick={() => start({ sample: s.name, format: "pdf" })}>
            Review PDF copy
          </button>
        </div>
        <p className="small">
          <a href={`/api/samples/${s.name}.docx`}>Download .docx</a> · <a href={`/api/samples/${s.name}.pdf`}>Download .pdf</a>
        </p>
      </div>
    </li>
  );

  return (
    <>
      <h1>New review</h1>
      <p className="lead">
        Upload a subscription agreement, investor questionnaire or other contract (PDF or Word). The app reads it into clauses, defined
        terms, cross-references and key facts, then runs the checks. It does not change your file.
      </p>
      <StorageNote cfg={cfg} />
      <section className="sheet grid cols2">
        <div className="empty">
          <h2>Your document</h2>
          <input
            type="file"
            accept=".pdf,.docx,.txt"
            aria-label="Document to review"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p>
            <b>Anyone with the link to this app can read what you upload here.</b>
          </p>
          <p className="small muted">PDF with a text layer, or Word .docx. Scanned PDFs (images) are not read in this version.</p>
          <button className="primary" disabled={!file || !!busy} onClick={() => start({})}>
            Run review
          </button>
        </div>
        <div>
          <label className="chk">
            <input type="checkbox" checked={useAi} disabled={!cfg?.ai} onChange={(e) => setUseAi(e.target.checked)} /> Also run the AI layer
            {cfg?.ai ? ` (${cfg.aiProvider}, ${cfg.aiModel})` : " (off: no AI key set)"}
          </label>
          <p className="small muted">
            The AI layer looks for contradictions, questionnaire logic errors and ambiguous wording. Every AI finding must quote the
            document exactly; a finding whose quote cannot be found is kept but marked &quot;needs human review&quot;.
          </p>
          <AiNote cfg={cfg} open />
          <p className="small muted">
            This choice applies to the samples below too. Decisions will be recorded as: {actor || "(enter your name at the top)"}
          </p>
        </div>
      </section>

      <h2>Or try an invented sample</h2>
      <ul className="panel samples">{SAMPLES.filter((s) => s.role !== ROUND_2).map(sampleRow)}</ul>

      <h2>Closed-loop demo</h2>
      <p className="lead">
        See the fund&apos;s earlier answers come back as suggestions when it sends a revised document. Two steps, in this order.
      </p>
      <ol className="panel samples steps">
        <li>
          <div>
            <h3>Load round 1, already answered by the fund</h3>
            <p className="small muted">
              Loads round 1 of the Kestrel Bay booklet as if the checklist had already gone to the fund and come back answered (the answers
              are invented and marked as demo setup in the audit trail). Loading it again replaces the earlier demo round 1, so the
              fund&apos;s answers are never counted twice.
            </p>
          </div>
          <div>
            <button disabled={!!busy} onClick={loadDemo}>
              Load demo round 1 (fund already answered)
            </button>
          </div>
        </li>
        {SAMPLES.filter((s) => s.role === ROUND_2).map(sampleRow)}
      </ol>
      {/* Stays in view at the bottom of the window, whichever button was pressed. */}
      {error && <div className="error float">{error}</div>}
      {busy && <div className="note float">{busy}</div>}
    </>
  );
}
