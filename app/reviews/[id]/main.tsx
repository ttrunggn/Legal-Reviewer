"use client";
// The first thing on a contract's page: where it is on its way to the form, the one thing to do now, and the
// contract itself. Reading and signing, the questions and the history stay one click away.
import Link from "next/link";
import { useState } from "react";
import type { PrecedentMatch } from "@core/learning/precedents";
import type { Review, ReviewSummary } from "@core/types";
import { nextStep, stageOf, type ReviewTab, type Stage } from "@core/review/present";
import { questionOf, statusOf } from "@core/review/workflow";
import { plural } from "../../components/badges";
import { Progress, type FlowStep } from "../../components/flow";
import type { Act } from "./page";
import { Reading } from "./reading";

const STEP: Record<Stage, FlowStep> = { legal: "legal", fund: "fund", sign: "sign", form: "form", earlier: "fund" };

const MORE: [ReviewTab, string][] = [
  ["sections", "Read and sign"],
  ["checklist", "Questions for the fund"],
  ["paths", "Investor paths"],
  ["audit", "History"],
];

export function Main({
  review,
  summary,
  precedents,
  act,
  goTo,
  start,
}: {
  review: Review;
  summary: ReviewSummary;
  precedents: Record<string, PrecedentMatch[]>; // what this fund answered earlier, by problem
  act: Act;
  goTo: (t: ReviewTab) => void;
  start: string | null; // the problem to open, when somebody came here for it
}) {
  const stage = stageOf(summary);
  const { counts } = summary;
  const back = review.answers?.checks.filter((c) => c.result === "back").length ?? 0;
  const who = review.result.ai.status === "ok" ? "The app" : "The rules"; // without the AI only the rules have looked
  return (
    <div className="wrap main-view">
      <Progress at={review.answers && stage === "legal" ? "again" : STEP[stage]} />
      {review.answers && <Answers review={review} />}
      {stage === "legal" && (
        <>
          <h2 className="big">
            {review.answers
              ? back > 0
                ? `${plural(back, "answer")} ${back === 1 ? "needs" : "need"} the Legal team`
                : "Every answer matches the new file"
              : counts.total > 0
                ? `Read the contract. ${who} marked ${plural(counts.total, "possible problem")} in it${summary.aiUnread === "running" ? " so far" : ""}`
                : `Read the contract. ${who} found nothing to mark${summary.aiUnread === "running" ? " so far" : ""}`}
          </h2>
          <p className="lead">
            The app can miss things, so read the whole contract, not only what is marked. Nothing goes to the fund before you approve the
            questions.
          </p>
        </>
      )}
      {stage === "fund" && <WithFund review={review} summary={summary} />}
      {stage === "sign" && (
        <section className="panel">
          <h2 className="big">
            {summary.aiUnread === "running"
              ? "Nothing is open so far, and the AI is still reading"
              : summary.aiUnread
                ? "Nothing is open so far, but the AI has not read the contract"
                : counts.total === 0
                  ? `${who} found no problem. Your team reads the contract and signs`
                  : "Nothing is open. Your team reads the contract and signs"}
          </h2>
          <p>
            The app can miss things, so a person reads and signs every section: {summary.sections.total - summary.sections.signed} of{" "}
            {summary.sections.total} left.
          </p>
          <NextButton summary={summary} goTo={goTo} />
        </section>
      )}
      {stage === "form" && (
        <section className="panel">
          <h2 className="big">The online form can be built</h2>
          <p>Every section is read and signed, and nothing is open.</p>
          <button onClick={() => goTo("sections")}>See who signed what</button>
        </section>
      )}
      {stage === "earlier" && (
        <section className="panel">
          <h2 className="big">The fund has sent a newer file</h2>
          <p>This page keeps what was asked and answered about the earlier one.</p>
          <div className="row">
            <Link className="btn primary" href={summary.newerId ? `/reviews/${summary.newerId}` : "/"}>
              Open the new file
            </Link>
          </div>
          <Questions review={review} />
        </section>
      )}
      {stage !== "legal" && <h2>The contract, and what the app marked in it</h2>}
      <Reading {...{ review, precedents, act, start }} live={stage === "legal"} past={stage === "earlier"} />
      <nav className="more-views" aria-label="More on this contract">
        <b>More on this contract:</b>
        {MORE.map(([tab, name]) => (
          <button key={tab} className="link" onClick={() => goTo(tab)}>
            {name}
          </button>
        ))}
      </nav>
    </div>
  );
}

function NextButton({ summary, goTo }: { summary: ReviewSummary; goTo: (t: ReviewTab) => void }) {
  const step = nextStep(summary);
  if (step.tab === "main") return null;
  return (
    <button className="primary big" onClick={() => goTo(step.tab as ReviewTab)}>
      {step.label}
    </button>
  );
}

// What the app settled by itself on a corrected file, and what it could not.
function Answers({ review }: { review: Review }) {
  const a = review.answers!;
  const of = (r: (typeof a.checks)[number]["result"]) => a.checks.filter((c) => c.result === r);
  const [settled, same, back] = [of("settled"), of("no-change"), of("back")];
  return (
    <section className="panel answers">
      <h2>The app checked the new file against the fund&apos;s {plural(a.checks.length, "answer")}</h2>
      <p>
        <b>{settled.length} settled.</b> {same.length > 0 && <b>{same.length} closed because the fund says no change is needed. </b>}
        <b>{back.length} back to the Legal team.</b>
        {a.keptAside > 0 &&
          ` ${plural(a.keptAside, "small thing")} you set aside before ${a.keptAside === 1 ? "stays" : "stay"} aside.`}{" "}
        <Link href={`/reviews/${a.reviewId}`}>Open the earlier file</Link>
      </p>
      <details className="more">
        <summary>See each answer</summary>
        <ul className="lines answers">
          {[...back, ...same, ...settled].map((c) => (
            <li key={c.issueId}>
              <span>
                <b>{c.title}</b>
                <br />
                The fund: {c.answer}
              </span>
              <span className={c.result === "back" ? "sev-text-S1" : "ok-text"}>{c.why}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

// The questions are out: the link to pass on, and what has come back.
function WithFund({ review, summary }: { review: Review; summary: ReviewSummary }) {
  const c = [...review.checklists].reverse().find((x) => x.link);
  const [copied, setCopied] = useState(false);
  const waiting = summary.correctedFile === "waiting" && summary.checklist?.status === "answered";
  const answered = summary.checklist ? summary.checklist.answered : 0;
  const link = c ? `${window.location.origin}/fund/${c.link}` : "";
  return (
    <section className="panel">
      <h2 className="big">{waiting ? "The fund has answered. Its corrected file comes next" : "Send this link to the fund"}</h2>
      {c && (
        <>
          <p>
            {waiting
              ? "The fund sends the corrected file on the same page. The app then checks it against the answers."
              : "The app sends no email. Copy the link and send it yourself. The fund answers on that page and sends its corrected file there."}
          </p>
          <div className="row link-row">
            <input type="text" readOnly aria-label="Link for the fund" value={link} onFocus={(e) => e.target.select()} />
            <button
              className={waiting ? "" : "primary"}
              onClick={async () => {
                await navigator.clipboard?.writeText(link).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy the link"}
            </button>
            <Link className="btn" href={`/fund/${c.link}`}>
              See the fund&apos;s page
            </Link>
          </div>
          <p className="small muted">
            Anyone who has this link can answer, so send it only to the fund. It shows the questions and the quoted words, not the rest of
            the contract.
          </p>
        </>
      )}
      <p>
        <b>
          {answered} of {summary.checklist?.total ?? 0} answered.
        </b>
      </p>
      <Questions review={review} />
      <p className="small muted">
        Did the corrected file come another way? <Link href="/new">Check it here</Link>.
      </p>
    </section>
  );
}

function Questions({ review }: { review: Review }) {
  const asked = review.checklists.flatMap((c) =>
    c.issueIds.map((id) => ({ i: review.result.issues.find((x) => x.id === id)!, r: c.responses[id] })),
  );
  if (asked.length === 0) return null;
  return (
    <details className="more">
      <summary>The questions and the answers</summary>
      <ul className="lines answers">
        {asked.map(({ i, r }) => (
          <li key={i.id}>
            <span>{questionOf(review, i)}</span>
            <span className={r ? "" : "muted"}>
              {r
                ? `${r.value && !r.note.includes(r.value) ? `${r.value}. ` : ""}${r.note}`
                : statusOf(review, i.id) === "on-checklist"
                  ? "Not sent"
                  : "No answer yet"}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
