// Spelling check: the suggested correction must be the word the writer meant, not just a word one letter away.
import { describe, expect, it } from "vitest";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks } from "@core/checks/engine";
import { analyzeSample } from "./helpers";

function suggestionFor(word: string): string | undefined {
  const doc = buildDocModel("t", "t.docx", "docx", [`1.1 The Subscriber has ${word} the form.`]);
  return runRuleChecks(doc).issues.find((i) => i.ruleId === "R-SPELL")?.fix?.replace;
}

describe("spelling suggestions", () => {
  it('sample booklet: "commited" is corrected to "committed"', async () => {
    const r = await analyzeSample("kestrel-bay-subscription-booklet.docx");
    const issue = r.issues.find((i) => i.ruleId === "R-SPELL" && i.title.includes("commited"));
    expect(issue?.fix?.replace).toBe("committed");
    expect(issue?.suggestion).toBe('Replace "commited" with "committed".');
  });

  // None of these is in the list of known misspellings, so they test how close words are ranked.
  it.each([
    ["omited", "omitted"],
    ["submited", "submitted"],
    ["permited", "permitted"],
    ["incured", "incurred"],
    ["aproved", "approved"],
    ["asigned", "assigned"],
    ["aquired", "acquired"],
  ])("%s is corrected to %s", (wrong, right) => {
    expect(suggestionFor(wrong)).toBe(right);
  });
});
