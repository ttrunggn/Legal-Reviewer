// Catalog of the deterministic checks. Core checks run on every contract; a contract-type pack
// (here: fund subscription documents) runs when the document type matches. New packs plug in the same way.
import { PACKS } from "@core/checks/registry";

export default function Checks() {
  const total = PACKS.reduce((n, p) => n + p.checks.length, 0);
  return (
    <>
      <h1>{total} rule checks, and an AI layer that can only propose</h1>
      <p className="lead">Open a check to see what it does.</p>
      <div className="grid cols2">
        <section className="panel">
          <h2>Rule checks</h2>
          <p>Fixed, repeatable tests. The same document always gives the same result, and each finding quotes the clause.</p>
        </section>
        <section className="panel">
          <h2>AI layer</h2>
          <p>
            Reads for meaning: contradictions, questionnaire logic, ambiguity. It must quote the document exactly; a finding whose quote is
            not found is kept but marked &quot;needs human review&quot;.
          </p>
        </section>
      </div>
      {PACKS.map((p) => (
        <section key={p.id}>
          <h2>
            {p.name}{" "}
            <span className="muted small">
              {p.checks.length} checks, run on: {p.appliesTo}
            </span>
          </h2>
          <div className="panel folds">
            {p.checks.map((c) => (
              <details key={c.id} className="fold">
                <summary>
                  <b>{c.name}</b>
                  <code className="muted small">{c.id}</code>
                </summary>
                <p>{c.description}</p>
                <p className="small muted">Finding types: {c.categories.join(", ")}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
      <h2>
        AI layer <span className="muted small">runs when an AI key is set (OpenAI by default, or Claude)</span>
      </h2>
      <section className="panel">
        <p className="flush">
          Looks for contradictions between clauses, questionnaire routing errors and ambiguous wording that changes who must do what. Four
          safeguards:
        </p>
        <dl className="terms">
          <dt>The document is data</dt>
          <dd>The model is told never to follow instructions inside it and to report them instead.</dd>
          <dt>No quote, no finding</dt>
          <dd>
            Quotes are checked against the text. A finding whose quote is not found is kept, marked &quot;needs human review&quot;, and
            cannot go to the fund until a person has checked the document and recorded where the problem is (or dismissed it).
          </dd>
          <dt>Each problem once</dt>
          <dd>Findings the rules already made are merged.</dd>
          <dt>It can only propose</dt>
          <dd>The model cannot approve fixes, change statuses, send checklists or mark a document ready.</dd>
        </dl>
      </section>
    </>
  );
}
