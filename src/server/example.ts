// The one mistake that the first page shows and the guided example follows: the Lanternfield sample gives
// two different minimum amounts. Everything here comes from the app's own rule checks, run when the site is
// built. Only the correction is made up: one amount is replaced and the same checks run again.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { extractParagraphs } from "@core/parse/extract";
import { buildDocModel } from "@core/parse/structure";
import { fundNameOf } from "@core/parse/fund";
import { runRuleChecks } from "@core/checks/engine";
import { fundAction } from "@core/review/workflow";
import { where } from "@core/review/export";
import { statementFor } from "@core/signoff/state";
import type { DocModel, Issue } from "@core/types";
import { EXAMPLE_SAMPLE } from "./samples";

const IN_BODY = "$1,000,000"; // in Section 2.2
const IN_ANNEX = "$500,000"; // in Annex A

// One sentence of the contract with the amount taken out, so a page can mark it.
export interface Place {
  where: string;
  before: string;
  value: string;
  after: string;
}
export interface Example {
  fund: string;
  places: Place[]; // as the fund first sent it
  corrected: { value: string; places: Place[] }[]; // the same two sentences, corrected to either amount
  question: string; // what the app proposes to ask the fund
  statement: string; // what a person signs for each part
}

const isIt = (i: Issue) => i.ruleId === "R-FACT" && i.title.startsWith("Minimum commitment differs");

function placeOf(doc: DocModel, e: Issue["evidence"][number], value: string): Place {
  const quote = e.quote.replace(IN_ANNEX, value).replace(IN_BODY, value);
  const at = quote.indexOf(value);
  if (at < 0 || !doc.paragraphs[e.paraIdx].text.includes(quote)) throw new Error(`Example: "${value}" is not in ${e.sectionId}.`);
  return {
    where: where(e.sectionId).replace(" / ", ", "),
    before: quote.slice(0, at),
    value,
    after: quote.slice(at + value.length),
  };
}

export async function buildExample(): Promise<Example> {
  const name = `${EXAMPLE_SAMPLE}.docx`;
  const { paragraphs } = await extractParagraphs(await readFile(path.join(process.cwd(), "samples", name)), "docx");
  const read = (text: string[]) => {
    const doc = buildDocModel("example", name, "docx", text);
    return { doc, issues: runRuleChecks(doc).issues };
  };
  const first = read(paragraphs);
  const issue = first.issues.find(isIt);
  if (!issue) throw new Error("Example: the checks no longer find the two minimum amounts.");
  const [a, b] = issue.evidence;
  // The fund may say that either amount is right. Whichever it is, the same checks must then be satisfied.
  const corrected = [IN_BODY, IN_ANNEX].map((value) => {
    const wrong = value === IN_BODY ? { at: b.paraIdx, was: IN_ANNEX } : { at: a.paraIdx, was: IN_BODY };
    const next = read(paragraphs.map((p, n) => (n === wrong.at ? p.replace(wrong.was, value) : p)));
    if (next.issues.some(isIt)) throw new Error("Example: correcting the amount did not settle the question.");
    return { value, places: [placeOf(next.doc, a, value), placeOf(next.doc, b, value)] };
  });
  return {
    fund: fundNameOf(first.doc) ?? "Sample fund",
    places: [placeOf(first.doc, a, IN_BODY), placeOf(first.doc, b, IN_ANNEX)],
    corrected,
    question: fundAction(issue),
    statement: statementFor({}, "signed"),
  };
}
