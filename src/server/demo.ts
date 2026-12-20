// Demo for the closed loop: builds round 1 of the Kestrel Bay booklet as if it had already gone to
// the fund and come back answered. Every step goes through the normal workflow rules
// (applyAction), so the audit trail shows exactly what happened, marked as demo setup.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { analyze } from "./analyze";
import { applyAction, needsHumanReview } from "@core/review/workflow";
import type { Review } from "@core/types";
import { newReview } from "@core/review/migrate";

interface DemoAnswer {
  ruleId: string;
  title: string;
  outcome: "resolved" | "not-applicable";
  note: string;
}

export async function buildDemoRound1(actor: string): Promise<Review> {
  const dir = path.join(process.cwd(), "samples");
  const fileName = "kestrel-bay-subscription-booklet.docx";
  const script = JSON.parse(await readFile(path.join(dir, "demo", "kestrel-round1-fund-answers.json"), "utf8")) as {
    default: { outcome: "resolved" | "not-applicable"; note: string };
    answers: DemoAnswer[];
  };
  const result = await analyze(await readFile(path.join(dir, fileName)), fileName, "docx", { ai: false });
  const who = `${actor} (demo setup)`;
  let review: Review = newReview(
    result,
    fileName,
    who,
    `Demo round 1: reviewed ${fileName}; the checklist and the fund's answers below are prefilled from samples/demo/kestrel-round1-fund-answers.json (invented).`,
  );
  const step = (a: Parameters<typeof applyAction>[2]) => {
    review = applyAction(review, who, a).review;
  };
  const ids = result.issues.filter((i) => !needsHumanReview(review, i)).map((i) => i.id);
  step({ type: "add-to-checklist", issueIds: ids });
  const cid = review.checklists[0].id;
  step({ type: "approve-checklist", checklistId: cid });
  step({ type: "mark-sent", checklistId: cid });
  for (const id of ids) {
    const issue = result.issues.find((i) => i.id === id)!;
    const a =
      script.answers.find((x) => x.ruleId === issue.ruleId && issue.title.toLowerCase().includes(x.title.toLowerCase())) ?? script.default;
    step({ type: "record-response", checklistId: cid, issueId: id, outcome: a.outcome, note: a.note });
  }
  return review;
}
