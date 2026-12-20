// Catalog of the deterministic checks. Core checks run on every contract; a contract-type pack
// (here: fund subscription documents) runs when the document type matches. New packs plug in the same way.
import { PACKS } from "@core/checks/registry";

export default function Checks() {
  return (
    <>
      <h1>Checks</h1>
      <p className="lead">
        Two layers. <b>Rule checks</b> are fixed, repeatable tests: the same document always gives the same result, and each finding quotes
        the clause. The <b>AI layer</b> reads for meaning (contradictions, questionnaire logic, ambiguity) and can only propose; its
        findings must quote the document exactly; a finding whose quote is not found is kept but marked &quot;needs human review&quot;.
      </p>
      {PACKS.map((p) => (
        <div key={p.id}>
          <h2>
            {p.name} <span className="muted small">· runs on: {p.appliesTo}</span>
          </h2>
          <table className="panel" style={{ padding: 0 }}>
            <thead>
              <tr>
                <th style={{ width: 130 }}>ID</th>
                <th style={{ width: 260 }}>Check</th>
                <th>What it does</th>
                <th style={{ width: 200 }}>Finding types</th>
              </tr>
            </thead>
            <tbody>
              {p.checks.map((c) => (
                <tr key={c.id}>
                  <td>
                    <code>{c.id}</code>
                  </td>
                  <td>{c.name}</td>
                  <td className="small">{c.description}</td>
                  <td className="small">{c.categories.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <h2>
        AI layer <span className="muted small">· runs when an AI key is set (OpenAI by default, or Claude)</span>
      </h2>
      <div className="panel small">
        <p style={{ marginTop: 0 }}>
          Looks for contradictions between clauses, questionnaire routing errors and ambiguous wording that changes who must do what.
          Safeguards:
        </p>
        <ul>
          <li>The document is sent as data; the model is told never to follow instructions inside it and to report them instead.</li>
          <li>
            Every finding must quote the document. Quotes are checked against the text. A finding whose quote is not found is kept, marked
            &quot;needs human review&quot;, and cannot go to the fund until a person has checked the document and recorded where the problem
            is (or dismissed it).
          </li>
          <li>Findings the rules already made are merged, so each problem appears once.</li>
          <li>The model can only propose. It cannot approve fixes, change statuses, send checklists or mark a document ready.</li>
        </ul>
      </div>
    </>
  );
}
