"use client";
// One contract, two ways to look at it: all of it with notes beside it, or only the problems. Both show the
// same problems with the same numbers and the same decisions, and there is one button to send them.
import { useMemo, useState } from "react";
import type { Issue, Review } from "@core/types";
import { legalList, weigh } from "@core/review/legal";
import { evidenceOf } from "@core/review/evidence";
import { placed } from "@core/review/places";
import { statusOf } from "@core/review/workflow";
import { plural } from "../../components/badges";
import { Contract, type Spot } from "./contract";
import { Problems } from "./legal";
import type { Act } from "./page";

export type View = "contract" | "problems";

// `live`: the Legal team is deciding. Otherwise both views only show what was decided and answered.
export function Views({
  review,
  act,
  view,
  setView,
  live,
}: {
  review: Review;
  act: Act;
  view: View | null;
  setView: (v: View) => void;
  live: boolean;
}) {
  const [at, setAt] = useState<Spot | null>(null);
  const [showFine, setShowFine] = useState(false); // off when the page opens
  const evidence = useMemo(() => evidenceOf(review), [review]);
  const l = legalList(review);
  const weights = weigh(l);
  const list = useMemo(() => placed(review), [review]);
  const open = (i: Issue) => statusOf(review, i.id) === "open";
  const go = (id: string, place: number, jump = true) => setAt((s) => ({ id, place, jump: (s?.jump ?? 0) + (jump ? 1 : 0) }));
  const show = (id: string, place: number) => {
    setView("contract");
    go(id, place);
  };
  const now = list.findIndex((p) => p.issue.id === at?.id);
  const step = (to: number) => go(list[to].issue.id, list[to].places.length ? 0 : -1);

  const toDecide = [...l.back.map((x) => x.issue), ...l.blocking, ...l.unproven].filter(open);
  const smallLeft = l.small.flatMap((k) => k.issues).filter(open);
  const worth = l.worth.filter(open);
  const asked = review.result.issues.filter((i) => statusOf(review, i.id) === "on-checklist").length + worth.length;
  const left = [...toDecide, ...smallLeft];
  const next = list.find((p) => left.some((i) => i.id === p.issue.id));
  const why = [
    toDecide.length > 0 && `${plural(toDecide.length, "problem")} to decide`,
    smallLeft.length > 0 && `${plural(smallLeft.length, "small thing")} to ask about or set aside`,
  ].filter(Boolean);

  return (
    <div className="views">
      <div className="views-bar">
        <div className="seg" role="group" aria-label="Two ways to see the contract">
          <button aria-pressed={view === "contract"} onClick={() => setView("contract")}>
            Full contract
          </button>
          <button aria-pressed={view === "problems"} onClick={() => setView("problems")}>
            Only the problems ({list.length})
          </button>
        </div>
        {view === "contract" && (
          <label className="switch" title={typeof evidence === "string" ? evidence : undefined}>
            <input
              type="checkbox"
              checked={showFine && typeof evidence !== "string"}
              disabled={typeof evidence === "string"}
              onChange={(e) => setShowFine(e.target.checked)}
            />
            {typeof evidence === "string" ? evidence : "Also show what the AI finds fine, with its evidence"}
          </label>
        )}
        {view === "contract" && list.length > 0 && (
          <div className="row">
            <button className="small-btn" disabled={now <= 0} onClick={() => step(now - 1)} aria-label="Previous problem">
              ↑
            </button>
            <span>{now < 0 ? plural(list.length, "problem") : `Problem ${now + 1} of ${list.length}`}</span>
            <button className="small-btn" disabled={now >= list.length - 1} onClick={() => step(now + 1)} aria-label="Next problem">
              ↓
            </button>
          </div>
        )}
      </div>
      {view && list.length > 0 && (
        <p className="views-note">
          {live && "Nothing goes to the fund before you approve the list. "}
          <span className="key">
            <mark className="S1">Must be settled</mark> <mark className="S2">Worth asking</mark> <mark className="S3">Small thing</mark>
          </span>
        </p>
      )}
      {view === "contract" && (
        <Contract
          {...{ review, list, weights, at, go, act, live }}
          evidence={showFine && typeof evidence !== "string" ? evidence : null}
          toList={(id) => {
            setView("problems");
            go(id, 0);
          }}
        />
      )}
      {view === "problems" && <Problems {...{ review, list, act, live, show }} l={l} weights={weights} at={at} />}
      {live && (
        <div className="legal-go">
          <p>
            {left.length > 0 ? (
              <>
                <b>Before you send:</b> {why.join(", ")}.{" "}
                {view === "contract" && next && (
                  <button className="link" onClick={() => step(list.indexOf(next))}>
                    Go to the next one
                  </button>
                )}
              </>
            ) : asked > 0 ? (
              <>
                <b>Everything is decided.</b> The fund gets {plural(asked, "question")} on one page.
                {review.result.ai.status === "running" && " The AI is still reading: what it finds will need a second list."}
              </>
            ) : (
              <>
                <b>Everything is decided,</b> and there is nothing to ask the fund.
              </>
            )}
          </p>
          <button
            className="primary big"
            disabled={left.length > 0 || asked === 0}
            onClick={() => act({ type: "approve-questions", issueIds: worth.map((i) => i.id) })}
          >
            Approve {plural(asked, "question")} and get the link
          </button>
        </div>
      )}
    </div>
  );
}
