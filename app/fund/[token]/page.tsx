"use client";
// What the fund sees when it opens the link: the questions, the words they are about, and a place to answer.
// Then it sends its corrected contract on the same page. Nothing else of the app is linked from here.
import Link from "next/link";
import { use, useEffect, useState } from "react";
import type { FundAnswer, FundPage, FundQuestion } from "@core/review/fund-side";
import { plural } from "../../components/badges";

// What the fund picked for one question, before it is sent.
interface Pick {
  choice: string; // one of the values, "fix" or "keep"
  note: string;
}
const answerOf = (p: Pick | undefined): FundAnswer | null => {
  if (!p) return null;
  const note = p.note.trim();
  if (p.choice === "fix") return { outcome: "resolved", note: note || "It will be fixed in the corrected contract." };
  if (p.choice === "keep") return note ? { outcome: "not-applicable", note } : null;
  if (!p.choice) return null;
  return { outcome: "resolved", value: p.choice, note: note || `${p.choice} is right.` };
};

export default function ForTheFund({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [page, setPage] = useState<FundPage | null>(null);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState<{ reviewId?: string } | null>(null);
  useEffect(() => {
    fetch(`/api/fund/${token}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setPage(j);
      })
      .catch((e) => setError(e.message));
  }, [token]);
  if (!page) return error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>;

  const open = page.questions.filter((q) => !q.answer);
  const missing = open.filter((q) => !answerOf(picks[q.id])).length;
  const pick = (id: string, p: Partial<Pick>) => setPicks((all) => ({ ...all, [id]: { ...(all[id] ?? { choice: "", note: "" }), ...p } }));
  // Every question that has no answer yet gets the same one.
  const fill = (of: (q: FundQuestion) => Pick) =>
    setPicks((all) => ({ ...all, ...Object.fromEntries(open.filter((q) => !answerOf(all[q.id])).map((q) => [q.id, of(q)])) }));
  const invented = (q: FundQuestion): Pick => {
    const a = q.invented!;
    return { choice: a.value && q.values.includes(a.value) ? a.value : a.outcome === "resolved" ? "fix" : "keep", note: a.note };
  };

  const post = async (url: string, init: RequestInit) => {
    setError("");
    if (!name.trim()) return setError("Enter your name first, so the team knows who answered.");
    setBusy(true);
    try {
      const r = await fetch(url, { method: "POST", ...init });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      return j;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const answers = Object.fromEntries(open.map((q) => [q.id, answerOf(picks[q.id])]));
    const next = await post(`/api/fund/${token}`, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, answers }),
    });
    if (next) {
      setPage(next);
      window.scrollTo(0, 0);
    }
  };
  const sendFile = async (file: File | null) => {
    const form = new FormData();
    form.set("name", name);
    if (file) form.set("file", file);
    else form.set("sample", "true");
    const r = await post(`/api/fund/${token}/file`, { body: form });
    if (r) setReceived(r);
  };

  if (received || page.done)
    return (
      <div className="fund-page">
        <section className="panel">
          <h1>Thank you. The corrected contract has arrived</h1>
          <p>The app has checked it against your answers. If anything is still open, the team will send you a new link.</p>
          {received?.reviewId && (
            <p>
              This contract is made up, so you can also{" "}
              <Link href={`/reviews/${received.reviewId}`}>go back to the team&apos;s side and see what is left</Link>.
            </p>
          )}
        </section>
      </div>
    );

  const nameBox = (
    <label className="ask-name">
      Your name
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
    </label>
  );
  return (
    <div className="fund-page">
      <p className="muted">{page.title}</p>
      {open.length === 0 ? (
        <section className="panel">
          <h1>All your answers are in. Now send the corrected contract</h1>
          <p>The app checks the new file against your answers, so you are only asked again about what is still open.</p>
          {nameBox}
          <FileBox busy={busy} send={sendFile} sample={page.sample} readBy={page.readBy} />
          {error && <div className="error">{error}</div>}
        </section>
      ) : (
        <>
          <h1>{plural(open.length, "question")} about your contract</h1>
          <p className="lead">
            The team that builds your online form found places where the contract does not agree with itself, or where something is missing.
            You decide what is right.
          </p>
          <p>
            Answer each question and send them all at the bottom. After that you can send the corrected contract, here on the same page. If
            you did not expect this link, check with the team before you answer.
          </p>
          {page.sample && (
            <div className="note row">
              <span className="spacer">This contract is made up. Answer as the fund would, or let the app fill in made-up answers.</span>
              <button className="small-btn" onClick={() => fill(invented)}>
                Fill in made-up answers
              </button>
            </div>
          )}
          <ol className="fund-list">
            {page.questions.map((q) => (
              <Question key={q.id} q={q} p={picks[q.id]} pick={(p) => pick(q.id, p)} />
            ))}
          </ol>
          <section className="panel">
            {nameBox}
            <div className="row">
              <button className="primary big" disabled={busy || missing > 0} onClick={send}>
                Send the answers
              </button>
              {missing > 0 && (
                <>
                  <span>{plural(missing, "question")} left</span>
                  <button className="link" onClick={() => fill(() => ({ choice: "fix", note: "" }))}>
                    We will fix all of these
                  </button>
                </>
              )}
            </div>
            {error && <div className="error">{error}</div>}
          </section>
        </>
      )}
    </div>
  );
}

function Question({ q, p, pick }: { q: FundQuestion; p?: Pick; pick: (p: Partial<Pick>) => void }) {
  if (q.answer)
    return (
      <li className="panel done">
        <p>{q.question}</p>
        <p>
          <b>Your answer:</b> {q.answer.note}
        </p>
      </li>
    );
  const options: [string, string][] = [
    ...q.values.map((v): [string, string] => [v, `${v} is right`]),
    ["fix", q.values.length > 0 ? "Neither: we will correct both" : "We will fix it in the corrected contract"],
    ["keep", "No change is needed, because…"],
  ];
  const must = p?.choice === "keep";
  return (
    <li className="panel">
      <h2>{q.question}</h2>
      <div className="q-quotes">
        {q.quotes.map((x, n) => (
          <blockquote key={n}>
            <b>{x.where}</b>
            <span className="words">
              <Marked text={x.quote} words={[...(x.mark ? [x.mark] : []), ...q.values]} />
            </span>
          </blockquote>
        ))}
      </div>
      <fieldset>
        <legend className="sr-only">Your answer</legend>
        {options.map(([value, label]) => (
          <label key={value} className="radio">
            <input type="radio" name={q.id} checked={p?.choice === value} onChange={() => pick({ choice: value })} /> {label}
          </label>
        ))}
      </fieldset>
      {p?.choice && (
        <textarea
          aria-label={must ? "Why is no change needed?" : "Add a note"}
          placeholder={must ? "Why is no change needed?" : "Add a note (you can leave this empty)"}
          value={p.note}
          onChange={(e) => pick({ note: e.target.value })}
        />
      )}
    </li>
  );
}

// The quoted words, with the part the question is about marked.
function Marked({ text, words }: { text: string; words: string[] }) {
  const w = words.find((x) => text.includes(x));
  if (!w) return text;
  const at = text.indexOf(w);
  return (
    <>
      {text.slice(0, at)}
      <mark className="S2">{w}</mark>
      {text.slice(at + w.length)}
    </>
  );
}

function FileBox({ busy, send, sample, readBy }: { busy: boolean; send: (f: File | null) => void; sample: boolean; readBy?: string }) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <div className="row">
        <input
          type="file"
          accept=".pdf,.docx,.txt"
          aria-label="Corrected contract"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <button className={sample ? "" : "primary"} disabled={!file || busy} onClick={() => send(file)}>
          Send this file
        </button>
      </div>
      <p className="small muted">
        Word (.docx), or a PDF with text in it. The team can open it{readBy && `, and an AI of ${readBy} reads its text`}.
      </p>
      {sample && (
        <div className="note row">
          <span className="spacer">This contract is made up, so a corrected one is ready to send.</span>
          <button className="primary" disabled={busy} onClick={() => send(null)}>
            {busy ? "Checking the file…" : "Send the made-up contract"}
          </button>
        </div>
      )}
    </>
  );
}
