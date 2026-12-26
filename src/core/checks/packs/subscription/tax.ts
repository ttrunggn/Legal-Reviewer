// Tax forms: U.S. persons give Form W-9, everybody else a Form W-8. A package that asks every investor
// for one of them collects the wrong form from half of them.
import type { Issue } from "../../../types";
import { sentences } from "../../../parse/facts";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

const EVERYONE = /\b(?:each|every|all)\s+(?:prospective\s+)?(?:investors?|subscribers?|limited partners?|purchasers?)\b/i;
const GIVES = /\b(?:deliver|provide|complete|submit|furnish|return|execute|sign)/i;
const ABROAD =
  /\bnon-?\s?(?:U\.\s?S\.|US|United States)|\boutside (?:of )?the (?:U\.S\.|United States)|\bforeign (?:person|investor|entity|individual)|\bwherever (?:organized|resident|located)|\bnot (?:a|an) (?:U\.S\.|United States) (?:tax )?person/i;
const AT_HOME = /\b(?:U\.S\.|US|United States) (?:tax )?persons?\b/i;

export const taxForms: CheckDef = {
  id: "S-TAX",
  pack: "subscription",
  name: "One tax form asked of every investor",
  description:
    "Form W-9 is for U.S. persons and Form W-8 for everyone else. Flags a package that lets both kinds of investor in and asks for only one of the two forms.",
  categories: ["missing-component"],
  run: ({ doc }) => {
    const all = doc.paragraphs.map((p) => p.text).join("\n");
    const [w9, w8] = [/\bW-?9\b/.test(all), /\bW-?8/.test(all)];
    if (w9 === w8) return [];
    const [form, other] = w9 ? ["Form W-9", "Form W-8"] : ["Form W-8", "Form W-9"];
    const asks = doc.paragraphs.flatMap((p) =>
      sentences(p.text)
        .filter((s) => (w9 ? /\bW-?9\b/ : /\bW-?8/).test(s))
        .map((quote) => ({ paraIdx: p.idx, quote })),
    );
    const everyone = asks.find((a) => EVERYONE.test(a.quote) && GIVES.test(a.quote));
    const missed = doc.paragraphs.find((p) => (w9 ? ABROAD : AT_HOME).test(p.text));
    // Asked of "the Investor" in a package that says nothing about investors abroad: nothing to conclude.
    if (!missed && !(everyone && w9 && ABROAD.test(everyone.quote))) return [];
    const ask = everyone ?? asks[0];
    const issues: (Issue | null)[] = [
      makeIssue(doc, {
        ruleId: "S-TAX",
        category: "missing-component",
        basis: "B",
        severity: "S1",
        resolution: "counsel",
        title: `Only ${form} is asked for, and ${w9 ? "non-U.S." : "U.S."} investors need ${other}`,
        description: `${sectionLabel(doc, doc.paragraphs[ask.paraIdx].sectionId)} asks for ${form}, and the package never mentions ${other}. ${form} is ${w9 ? "only for U.S. persons" : "only for persons who are not U.S. persons"}, and the package also takes investors ${w9 ? "outside the United States" : "in the United States"}. The form would collect the wrong document from them.`,
        evidence: [
          ask,
          ...(missed && missed.idx !== ask.paraIdx
            ? [{ paraIdx: missed.idx, quote: (missed.text.match(w9 ? ABROAD : AT_HOME) ?? [""])[0] }]
            : []),
        ],
        suggestion: `Ask counsel which ${other} applies to which investors and add it.`,
        counselQuestion: `The package asks for ${form} only. Which tax form should ${w9 ? "investors who are not U.S. persons" : "U.S. persons"} provide?`,
        confidence: 0.8,
      }),
    ];
    return compact(issues);
  },
};
