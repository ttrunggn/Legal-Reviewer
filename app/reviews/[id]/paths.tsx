"use client";
// Investor path simulation: each investor type (and each answer the routing depends on) walked
// through the questionnaire, following the questionnaire's own instructions.
import type { Review } from "@core/types";

export function InvestorPaths({ review }: { review: Review }) {
  const paths = review.result.paths ?? [];
  if (paths.length === 0)
    return (
      <div className="panel muted">
        No investor questionnaire with investor types was found in this document, so there are no paths to simulate.
      </div>
    );
  const bad = paths.filter((p) => p.problems.length > 0).length;
  return (
    <>
      <p className="small muted" style={{ marginTop: 0 }}>
        The app plays each type of investor the questionnaire offers, with each answer to the yes/no questions its instructions depend on,
        and follows the instructions as written. {bad} of {paths.length} simulated investors hit a problem. Problems that need a decision
        are also listed on the Findings tab.
      </p>
      <table className="panel" style={{ padding: 0 }}>
        <thead>
          <tr>
            <th style={{ width: 230 }}>Simulated investor</th>
            <th>Path the questionnaire gives</th>
            <th style={{ width: 110 }}>AML/KYC list</th>
            <th style={{ width: 110 }}>Tax form</th>
          </tr>
        </thead>
        <tbody>
          {paths.map((p) => (
            <tr key={p.persona}>
              <td>
                <b>{p.investorType}</b>
                {Object.entries(p.answers).map(([k, v]) => (
                  <div key={k} className="small muted">
                    {p.persona.split(", ").find((x) => x.endsWith(`: ${v}`)) ?? `${k}: ${v}`}
                  </div>
                ))}
              </td>
              <td>
                <div className="path">
                  {p.steps.length === 0 && <span className="step">No special instructions: goes through the questionnaire in order</span>}
                  {p.steps.map((s, n) => (
                    <span
                      key={n}
                      className={`step ${s.problem ? "bad" : s.action === "sign" || s.action === "stop" ? "end" : ""}`}
                      title={s.problem}
                    >
                      {s.action === "complete"
                        ? "Complete"
                        : s.action === "skip"
                          ? "Skip"
                          : s.action === "sign"
                            ? "Sign"
                            : s.action === "stop"
                              ? "Stop"
                              : "Go to"}{" "}
                      {s.action === "sign" ? "" : s.target}
                      {s.title ? ` (${s.title.length > 30 ? s.title.slice(0, 30) + "…" : s.title})` : ""}
                      {!s.exists ? " (not found)" : ""}
                    </span>
                  ))}
                </div>
                {p.problems.map((x, n) => (
                  <div key={n} className="small" style={{ color: "var(--s1)" }}>
                    {x}
                  </div>
                ))}
              </td>
              <td className="small">{p.amlListed ? "Listed" : <span style={{ color: "var(--s2)" }}>Not listed</span>}</td>
              <td className="small">
                {p.taxFormReferenced ? "W-9 / W-8 referenced" : <span style={{ color: "var(--s2)" }}>Not referenced</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
