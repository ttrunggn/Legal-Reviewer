// Text that never reached the app: pages that are pictures, and clauses that stop in the middle. A person
// signs what the app shows, so a hole in the text has to be reported, not passed over in silence.
import { romanToInt } from "../../../parse/structure";
import type { Issue } from "../../../types";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

// A line that ends on one of these, with no full stop or semicolon, is waiting for more words.
const DANGLING = /(?<![;,.:]\s)\b(?:the|a|an|of|to|or|and|by|with|from|in|for|any|such|its|their|that|which|is|are|be|shall|not)$/i;
const MARKER = /^\(([a-zA-Z]{1,4})\)\s/;

// Could `next` be the item after `last` in one list? (h) -> (i), (ii) -> (iii), (z) -> (aa), (bb) -> (cc).
function follows(last: string, next: string): boolean {
  if (last.length === next.length && /^(.)\1*$/.test(last) && /^(.)\1*$/.test(next))
    if (next.charCodeAt(0) === last.charCodeAt(0) + 1) return true;
  if (last === "z" && next === "aa") return true;
  const [a, b] = [romanToInt(last), romanToInt(next)];
  return a !== null && b !== null && b === a + 1;
}
const startsList = (m: string) => /^(?:a|A|i|I|1)$/.test(m);

export const cutText: CheckDef = {
  id: "R-CUT",
  pack: "core",
  name: "Text missing from the file",
  description:
    "Finds pages of a PDF that hold a picture and no text (usually a scan), and clauses that stop in the middle of a sentence and jump to a later item of a list. Somebody has to read the original there.",
  categories: ["missing-text"],
  run: ({ doc }) => {
    const issues: (Issue | null)[] = [];
    const first = doc.paragraphs[0];
    for (const page of doc.picturePages ?? [])
      issues.push(
        makeIssue(doc, {
          ruleId: "R-CUT",
          category: "missing-text",
          basis: "A",
          severity: "S1",
          resolution: "reviewer",
          title: `Page ${page} is a picture: the app could not read it`,
          description: `Page ${page} of the PDF holds a picture and no text, so nothing on it has been checked. (The words quoted below are only the start of the document.)`,
          evidence: [{ paraIdx: 0, quote: first?.text.slice(0, 60) ?? "" }],
          suggestion: `Ask the fund for a version of page ${page} with real text, or read the page itself and check it by hand.`,
          confidence: 0.9,
          about: `page ${page}`,
        }),
      );
    doc.paragraphs.forEach((p, i) => {
      const next = doc.paragraphs[i + 1];
      const item = next?.text.match(MARKER)?.[1];
      if (!item || !DANGLING.test(p.text) || startsList(item)) return;
      // The item before it may be a few paragraphs back; a list that goes on in order is not cut.
      const seen = [p, ...doc.paragraphs.slice(Math.max(0, i - 40), i).reverse()]
        .flatMap((x) => [x.text.match(MARKER)?.[1], ...Array.from(x.text.matchAll(/\s\(([a-zA-Z]{1,4})\)\s/g), (m) => m[1])])
        .filter((x): x is string => !!x);
      if (seen.some((x) => follows(x, item))) return;
      issues.push(
        makeIssue(doc, {
          ruleId: "R-CUT",
          category: "missing-text",
          basis: "A",
          severity: "S1",
          resolution: "reviewer",
          title: `Text is missing before (${item}) in ${sectionLabel(doc, next.sectionId)}`,
          description: `The sentence stops at "${p.text.split(/\s+/).slice(-6).join(" ")}" and the next line is (${item}), with no item before it. Something between them did not reach the app, or is not in the file.`,
          evidence: [
            { paraIdx: p.idx, quote: p.text.split(/\s+/).slice(-9).join(" ") },
            { paraIdx: next.idx, quote: next.text.split(/\s+/).slice(0, 8).join(" ") },
          ],
          suggestion: "Compare this place with the original file. If the text is missing there too, ask the fund for the full clause.",
          counselQuestion: `The text between "${p.text.split(/\s+/).slice(-6).join(" ")}" and item (${item}) seems to be missing. What does the full clause say?`,
          confidence: 0.85,
        }),
      );
    });
    return compact(issues);
  },
};
