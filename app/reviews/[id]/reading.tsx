"use client";
// The one way to look at a contract and to decide: all of it, with a note beside each problem. There is no list
// of only the problems, because the app can miss things and somebody has to read the contract. One button sends
// what was decided.
import { useMemo, useState } from "react";
import type { PrecedentMatch } from "@core/learning/precedents";
import type { Issue, Review } from "@core/types";
import { legalList, weigh } from "@core/review/legal";
import { evidenceOf } from "@core/review/evidence";
import { placed } from "@core/review/places";
import { statusOf } from "@core/review/workflow";
import { plural } from "../../components/badges";
import { Contract, type Spot } from "./contract";
import type { Act } from "./page";

// `live`: the Legal team is deciding. Otherwise the notes show what was decided and answered, and one can be
// opened again. `past`: the fund has sent a newer file, so nothing changes here any more.
export function Reading({
  review,
  precedents,
  act,
  live,
  past,
  start,
}: {
  review: Review;
  precedents: Record<string, PrecedentMatch[]>;
  act: Act;
  live: boolean;
  past: boolean;
  start: string | null;
}) {
  const [showFine, setShowFine] = useState(false); // off when the page opens
  const evidence = useMemo(() => evidenceOf(review), [review]);
  const l = legalList(review);
  const weights = weigh(l);
  const list = useMemo(() => placed(review), [review]);
  const [at, setAt] = useState<Spot | null>(() => {
    const p = list.find((x) => x.issue.id === start);
    return p ? { id: p.issue.id, place: p.places.length ? 0 : -1, jump: 1 } : null;
  });
  const open = (i: Issue) => statusOf(review, i.id) === "open";
  const go = (id: string, place: number, jump = true) => setAt((s) => ({ id, place, jump: (s?.jump ?? 0) + (jump ? 1 : 0) }));
  const now = list.findIndex((p) => p.issue.id === at?.id);
  const step = (to: number) => go(list[to].issue.id, list[to].places.length ? 0 : -1);

  const back = l.back.map((x) => x.issue).filter(open);
  const toDecide = [...l.blocking, ...l.unproven].filter(open);
  const smallLeft = l.small.flatMap((k) => k.issues).filter(open);
  const worth = l.worth.filter(open);
  const asked = review.result.issues.filter((i) => statusOf(review, i.id) === "on-checklist").length + worth.length;
  const left = [...back, ...toDecide, ...smallLeft];
  const next = list.find((p) => left.some((i) => i.id === p.issue.id));
  const why = [
    back.length > 0 && `${plural(back.length, "problem")} not settled by the fund's answer`,
    toDecide.length > 0 && `${plural(toDecide.length, "problem")} to decide`,
    smallLeft.length > 0 && `${plural(smallLeft.length, "small thing")} to ask about or set aside`,
  ].filter(Boolean);

  return (
    <div className="views">
      <div className="views-bar">
        <label className="switch" title={typeof evidence === "string" ? evidence : undefined}>
          <input
            type="checkbox"
            checked={showFine && typeof evidence !== "string"}
            disabled={typeof evidence === "string"}
            onChange={(e) => setShowFine(e.target.checked)}
          />
          {typeof evidence === "string" ? evidence : "Also show what the AI finds fine, with its evidence"}
        </label>
        {list.length > 0 && (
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
      {list.length > 0 && (
        <p className="views-note">
          <span className="key">
            <mark className="S1">Must be settled</mark> <mark className="S2">Worth asking</mark> <mark className="S3">Small thing</mark>
          </span>
        </p>
      )}
      <Contract
        {...{ review, precedents, list, weights, kinds: l.small, at, go, act, live, past }}
        evidence={showFine && typeof evidence !== "string" ? evidence : null}
      />
      {live && (
        <div className="legal-go">
          <p>
            {left.length > 0 ? (
              <>
                <b>Before you send:</b> {why.join(", ")}.{" "}
                {next && (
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
