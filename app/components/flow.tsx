// What happens to a contract, and who does each step. The same words are used in the guided example and on each
// contract's own page.
export const STEPS = {
  check: ["The app", "checks the contract"],
  legal: ["Your Legal team", "goes through the list and approves the questions for the fund"],
  fund: ["The fund", "opens a link, answers, and sends a corrected contract"],
  again: ["The app", "checks the corrected contract against those answers"],
  sign: ["Your team", "reads all of it and signs"],
  form: ["The online form", "can be built"],
} as const;
export type FlowStep = keyof typeof STEPS;

export const PROBLEM: FlowStep[] = ["check", "legal", "fund", "again", "sign", "form"];

// The steps as a line of progress: what is done, and where the contract is now.
export function Progress({ at }: { at: FlowStep }) {
  const now = PROBLEM.indexOf(at);
  return (
    <ol className="walk-steps" aria-label="Steps">
      {PROBLEM.map((k, n) => (
        <li key={k} className={n < now ? "past" : n === now ? "on" : ""} aria-current={n === now ? "step" : undefined}>
          <b>{STEPS[k][0]}</b> {STEPS[k][1]}
        </li>
      ))}
    </ol>
  );
}
