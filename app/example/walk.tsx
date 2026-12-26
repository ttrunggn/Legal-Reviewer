"use client";
// The guided example: one mistake in the sample contract, from the moment the app finds it until the form
// can be built, one step on the screen at a time. Nothing is saved until the last button, which opens the
// same contract in the full app.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Example } from "@server/example";
import { EXAMPLE_SAMPLE } from "@server/samples";
import { useActor, saveActor } from "../components/actor";
import { PROBLEM, Progress } from "../components/flow";
import { Places } from "../components/places";
import { startReview } from "../components/start";

export function Walk({ example }: { example: Example }) {
  const [at, setAt] = useState(0);
  const [kept, setKept] = useState(false); // "Not a problem" was pressed at the Legal step
  const [answer, setAnswer] = useState(example.corrected[0]); // the amount the fund says is right
  const heading = useRef<HTMLHeadingElement | null>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [at]);
  const go = (n: number) => {
    moved.current = true;
    setKept(false);
    setAt(n);
  };
  const next = (label: string) => (
    <button className="primary big" onClick={() => go(at + 1)}>
      {label}
    </button>
  );

  const pages: { title: string; body: React.ReactNode; action: React.ReactNode }[] = [
    {
      title: "The app found two different minimums",
      body: (
        <>
          <p>What is the least an investor can put in? The contract says it in two places, and the two amounts don&apos;t match.</p>
          <Places places={example.places} />
          <p>
            <b>The app doesn&apos;t choose.</b> An online form can only have one minimum, and only the fund knows which one is right.
          </p>
        </>
      ),
      action: next("Show it to the Legal team"),
    },
    {
      title: "Is this a real problem? The Legal team decides",
      body: (
        <>
          <p>
            You are on the Legal team now. {example.places[0].where} also lets the fund accept a smaller amount, so this needs a person: is
            it a mistake, or meant that way? The app has already written the question for the fund:
          </p>
          <blockquote className="letter">{example.question}</blockquote>
          <p>Keep the question, change it, or drop it. Nothing goes to the fund before a person has approved it.</p>
          {kept && (
            <div className="note" role="status">
              Then you would write why, and it would be closed under your name. Here the form still needs one minimum, so ask the fund.
            </div>
          )}
        </>
      ),
      action: (
        <>
          {next("Yes, ask the fund")}
          <button onClick={() => setKept(true)}>Not a problem</button>
        </>
      ),
    },
    {
      title: "The fund answers on its own page",
      body: (
        <>
          <p>
            The Legal team approves all its questions in one go and sends the fund one link. The page behind it shows only the questions.
            You are the fund now. Which amount is right?
          </p>
        </>
      ),
      action: example.corrected.map((c) => (
        <button
          key={c.value}
          className="primary big"
          onClick={() => {
            setAnswer(c);
            go(at + 1);
          }}
        >
          {c.value} is right
        </button>
      )),
    },
    {
      title: "The app checks the new file against your answer",
      body: (
        <>
          <p>You answered {answer.value}, and the corrected file now says so in both places. This question closes by itself.</p>
          <Places places={answer.places} match />
          <p>
            If the file still said something else, the question would go back to the Legal team. Every other mistake in this sample goes the
            same way.
          </p>
        </>
      ),
      action: next("Go on to the sign-off"),
    },
    {
      title: "Your team reads all of it and signs",
      body: (
        <>
          <p>The app can miss things. So a person reads every part of the contract and puts their name to each one:</p>
          <blockquote className="letter">{example.statement}</blockquote>
        </>
      ),
      action: next("Sign off (example)"),
    },
    {
      title: "The online form can be built",
      body: (
        <p>
          Everything is settled and signed, so your team can start on the form. A contract without problems goes from the check straight to
          the sign-off.
        </p>
      ),
      action: <OpenInApp />,
    },
  ];
  const page = pages[at];
  return (
    <div className="walk">
      <p className="muted">Example with an invented contract: {example.fund}</p>
      <Progress at={PROBLEM[at]} />
      <section className="panel">
        <p className="muted count">
          Step {at + 1} of {pages.length}
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {page.title}
        </h1>
        {page.body}
        <div className="row walk-go">
          {page.action}
          {at > 0 && (
            <button className="link" onClick={() => go(at - 1)}>
              Back
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

// The same contract as a real review, with everything the app found in it.
function OpenInApp() {
  const router = useRouter();
  const actor = useActor();
  const [name, setName] = useState("");
  const [asked, setAsked] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const open = async () => {
    const who = actor.trim() || name.trim();
    if (!who) {
      setAsked(true);
      return;
    }
    if (!actor.trim()) saveActor(who);
    setState({ busy: true });
    try {
      const id = await startReview({ actor: who, sample: EXAMPLE_SAMPLE, format: "docx" });
      router.push(`/reviews/${id}`);
    } catch (e) {
      setState({ error: (e as Error).message });
    }
  };
  return (
    <>
      {asked && !actor.trim() && (
        <label className="ask-name">
          Your name, so the app can record who checks this contract
          <input type="text" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <button className="primary big" disabled={state.busy} onClick={open}>
        {state.busy ? "Checking the contract…" : "Try it yourself on this contract"}
      </button>
      <Link className="btn" href="/new">
        Add your own contract
      </Link>
      {state.error && <div className="error">{state.error}</div>}
    </>
  );
}
