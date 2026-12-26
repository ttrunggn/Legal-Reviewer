"use client";
// Add a contract: a file of one's own, or one of the samples.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SAMPLES } from "@server/samples";
import { getActor } from "../components/actor";
import { needName } from "../components/ask-name";
import { StorageNote, readingsLeft, useConfig } from "../components/config-note";
import { startReview } from "../components/start";

const TO_START = SAMPLES.filter((s) => s.role === "first");
const ANSWERED = SAMPLES.find((s) => s.name === "kestrel-bay-subscription-booklet-v2")!;

export default function AddContract() {
  const router = useRouter();
  const cfg = useConfig();
  const [file, setFile] = useState<File | null>(null);
  const [withAi, setWithAi] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(saying: string, start: () => Promise<string>) {
    setError("");
    setBusy(saying);
    try {
      router.push(`/reviews/${await start()}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  }
  // A file of one's own is added under a name. A sample opens without one.
  const upload = async () => {
    const limit = cfg?.maxUploadMb ?? 4;
    if (file!.size > limit * 1024 * 1024) {
      setError(`This file is ${(file!.size / 1024 / 1024).toFixed(1)} MB. The limit is ${limit} MB.`);
      return;
    }
    const actor = await needName();
    if (actor !== null) run("Reading the contract…", () => startReview({ actor, file: file!, ai: String(withAi) }));
  };
  const sample = (name: string, format: "docx" | "pdf") =>
    run("Opening the sample…", () => startReview({ actor: getActor(), sample: name, format }));
  const answered = () =>
    run("Opening the sample…", async () => {
      const r = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actor: getActor() }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      return j.id;
    });

  return (
    <>
      <h1>Add a contract</h1>
      <StorageNote cfg={cfg} />
      <section className="panel add-file">
        <input
          type="file"
          accept=".pdf,.docx,.txt"
          aria-label="Contract to add"
          onChange={(e) => {
            setError("");
            setFile(e.target.files?.[0] ?? null);
          }}
        />
        <p className="small muted">
          Word (.docx), or a PDF with text in it{cfg && `, up to ${cfg.maxUploadMb} MB`}. A scanned PDF can&apos;t be read.
        </p>
        <p>
          <b>Only sample or public documents, never a client&apos;s:</b> anyone with the link to this app can open what you add.
        </p>
        {cfg?.ai && (
          <>
            <label className="chk">
              <input type="checkbox" checked={withAi} onChange={(e) => setWithAi(e.target.checked)} /> Have the AI read it. Its text is sent
              to {cfg.ai}.
            </label>
            <p className="small muted">
              {withAi ? readingsLeft(cfg) : "Without the AI, only the rules look at it, and they miss what has to be read for its meaning."}
            </p>
          </>
        )}
        {cfg && !cfg.ai && (
          <p className="note">
            <b>The AI can&apos;t read your file yet,</b> because no AI key is set on this site. Only the rules will look at it.
          </p>
        )}
        <div className="row">
          <button className="primary" disabled={!file || !!busy} onClick={upload}>
            Check this contract
          </button>
        </div>
      </section>

      <h2>Or open a sample</h2>
      <ul className="panel samples">
        {TO_START.map((s) => (
          <li key={s.name}>
            <div>
              <h3>{s.title}</h3>
              <p className="small muted">{s.about}</p>
            </div>
            <div>
              <div className="row">
                <button disabled={!!busy} onClick={() => sample(s.name, "docx")}>
                  Open the Word file
                </button>
                <button disabled={!!busy} onClick={() => sample(s.name, "pdf")}>
                  Open the PDF
                </button>
              </div>
              <p className="small">
                Download it: <a href={`/api/samples/${s.name}.docx`}>Word</a> · <a href={`/api/samples/${s.name}.pdf`}>PDF</a>
              </p>
            </div>
          </li>
        ))}
        <li>
          <div>
            <h3>{ANSWERED.title}</h3>
            <p className="small muted">{ANSWERED.about}</p>
          </div>
          <div className="row">
            <button disabled={!!busy} onClick={answered}>
              Open the corrected file
            </button>
          </div>
        </li>
      </ul>
      {/* Stays in view at the bottom of the window, whichever button was pressed. */}
      {error && (
        <div className="error float" role="alert">
          {error}
        </div>
      )}
      {busy && (
        <div className="note float" role="status">
          {busy}
        </div>
      )}
    </>
  );
}
