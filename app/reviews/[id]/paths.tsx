"use client";
// Investor path simulation: each investor type (and each answer the routing depends on) walked
// through the questionnaire, following the questionnaire's own instructions.
import type { PathStep, Review } from "@core/types";

const VERB: Record<string, string> = { complete: "Complete", skip: "Skip", sign: "Sign", stop: "Stop" };
const stepText = (s: PathStep) =>
  [
    VERB[s.action] ?? "Go to",
    s.action === "sign" ? "" : s.target,
    s.title ? `(${s.title.length > 30 ? `${s.title.slice(0, 30)}…` : s.title})` : "",
    s.exists ? "" : "(not found)",
  ]
    .filter(Boolean)
    .join(" ");

export function InvestorPaths({ review }: { review: Review }) {
  const paths = review.result.paths ?? [];
  if (paths.length === 0)
    return (
      <div className="sheet empty">
        <p>No investor questionnaire with investor types was found in this document, so there are no paths to simulate.</p>
      </div>
    );
  const bad = paths.filter((p) => p.problems.length > 0).length;
  return (
    <section className="sheet">
      <h2>
        {bad} of {paths.length} simulated investors hit a problem
      </h2>
      <p className="muted">
        The app plays each type of investor the questionnaire offers, with each answer to the yes/no questions its instructions depend on,
        and follows the instructions as written. Problems that need a decision are also on the Findings tab.
      </p>
      {paths.map((p) => (
        <div key={p.persona} className="investor">
          <div>
            <b>{p.investorType}</b>
            {Object.entries(p.answers).map(([k, v]) => (
              <div key={k} className="small muted">
                {p.persona.split(", ").find((x) => x.endsWith(`: ${v}`)) ?? `${k}: ${v}`}
              </div>
            ))}
          </div>
          <div>
            <div className="path">
              {p.steps.length === 0 && <span className="step">No special instructions: goes through the questionnaire in order</span>}
              {p.steps.map((s, n) => (
                <span
                  key={n}
                  className={`step ${s.problem ? "bad" : s.action === "sign" || s.action === "stop" ? "end" : ""}`}
                  title={s.problem}
                >
                  {stepText(s)}
                </span>
              ))}
            </div>
            {p.problems.map((x, n) => (
              <p key={n} className="sev-text-S1">
                {x}
              </p>
            ))}
            <p className="small muted">
              AML/KYC list: {p.amlListed ? "listed" : <b className="warn-text">not listed</b>} · Tax form:{" "}
              {p.taxFormReferenced ? "W-9 / W-8 referenced" : <b className="warn-text">not referenced</b>}
            </p>
          </div>
        </div>
      ))}
    </section>
  );
}
