// Amounts that U.S. rules set and change over time. A form that was right when it was written can let the
// wrong investor in today, and nothing inside the document shows it.
import type { Issue } from "../../../types";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

// Sources read on this day: SEC order 2026-08480 (Federal Register, May 1, 2026) and release IA-5904
// (2021) for qualified clients; sec.gov "Accredited Investors" (reviewed April 24, 2026) for accredited
// investors; section 2(a)(51) of the Investment Company Act for qualified purchasers.
export const LIMITS_CHECKED = "2026-12-23";

// Qualified client, rule 205-3 under the Advisers Act: each row holds from its date on.
const QUALIFIED_CLIENT = [
  { from: "2026-06-29", worth: 2_700_000, managed: 1_400_000 },
  { from: "2021-08-16", worth: 2_200_000, managed: 1_100_000 },
  { from: "2016-08-15", worth: 2_100_000, managed: 1_000_000 },
  { from: "2011-09-19", worth: 2_000_000, managed: 1_000_000 },
];
const ACCREDITED = { worth: 1_000_000, income: 200_000, joint: 300_000 };
const PURCHASER = { individual: 5_000_000, entity: 25_000_000 };

const MONEY = String.raw`(?:US\$|U\.S\.\s?\$|\$)\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s?million)`;
const amount = (s: string) => (/million/i.test(s) ? Math.round(parseFloat(s) * 1e6) : Number(s.replace(/,/g, "")));
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export const legalLimits: CheckDef = {
  id: "S-LIMIT",
  pack: "subscription",
  name: "Legal limit is out of date",
  description: `Compares the qualified client, accredited investor and qualified purchaser amounts with the U.S. rules in force on the day the document is reviewed (list checked ${day(LIMITS_CHECKED)}). A lower amount lets in investors who no longer qualify. A higher one is the fund's choice and is not reported.`,
  categories: ["outdated-limit"],
  run: ({ doc }) => {
    const on = doc.uploadedAt.slice(0, 10);
    const client = QUALIFIED_CLIENT.find((x) => x.from <= on);
    const issues: (Issue | null)[] = [];
    const report = (paraIdx: number, quote: string, found: number, rule: string, now: number, since?: string) => {
      const where = sectionLabel(doc, doc.paragraphs[paraIdx].sectionId);
      issues.push(
        makeIssue(doc, {
          ruleId: "S-LIMIT",
          category: "outdated-limit",
          basis: "B",
          severity: "S1",
          resolution: "counsel",
          title: `${rule} is ${usd(found)} here, and the rule says ${usd(now)}`,
          description: `${where} uses ${usd(found)}. ${since ? `Since ${day(since)} the amount is ${usd(now)} for new contracts.` : `The amount in the rule is ${usd(now)}.`} A form built from this text would let in investors who do not qualify. If this package only records a contract signed ${since ? `before ${day(since)}` : "under an older rule"}, the figure can be right: dismiss the finding and say so.`,
          evidence: [{ paraIdx, quote }],
          suggestion: `Ask counsel to confirm the current amount and correct ${where}.`,
          counselQuestion: `${where} states ${usd(found)}. Should it be ${usd(now)}, the amount in force${since ? ` since ${day(since)}` : ""}?`,
          confidence: 0.85,
        }),
      );
    };

    doc.paragraphs.forEach((p, i) => {
      const near = doc.paragraphs
        .slice(Math.max(0, i - 3), i + 1)
        .map((x) => x.text)
        .join(" ");
      // Each amount belongs to the words just before it, back to the amount or the option before that one.
      let from = 0;
      for (const m of p.text.matchAll(new RegExp(MONEY, "g"))) {
        const before = p.text.slice(from, m.index);
        const value = amount(m[1]);
        const start = Math.max(before.search(/\S/), before.length - 90);
        const quote = p.text.slice(from + start, m.index + m[0].length).replace(/^\S*\s/, "");
        from = m.index + m[0].length;
        const aboutClient = /qualified client|205-3/i.test(near);
        const aboutPurchaser = /qualified purchaser|2\(a\)\(51\)/i.test(near);
        if (/net worth/i.test(before)) {
          // $1.5 million and more is never the accredited investor test, whatever stands around it.
          if (client && value < client.worth && (value >= 1_500_000 || (aboutClient && value !== ACCREDITED.worth)))
            report(p.idx, quote, value, "Qualified client net worth", client.worth, client.from);
          else if (value < ACCREDITED.worth && /accredited|natural person|spouse|individual/i.test(near))
            report(p.idx, quote, value, "Accredited investor net worth", ACCREDITED.worth);
        } else if (/under (?:the )?management/i.test(`${before} ${p.text.slice(from, from + 40)}`) && aboutClient) {
          if (client && value < client.managed)
            report(p.idx, quote, value, "Qualified client assets under management", client.managed, client.from);
        } else if (/\bincome\b/i.test(before) && /accredited|natural person|spouse/i.test(near)) {
          const joint = /\bjoint|together with|spouse/i.test(before);
          const now = joint ? ACCREDITED.joint : ACCREDITED.income;
          if (value < now && value >= 50_000) report(p.idx, quote, value, `Accredited investor ${joint ? "joint " : ""}income`, now);
        } else if (
          /\binvestments\b/i.test(p.text.slice(from, from + 60)) &&
          aboutPurchaser &&
          /not less than|at least|exceed/i.test(before)
        ) {
          if (value < PURCHASER.individual) report(p.idx, quote, value, "Qualified purchaser investments", PURCHASER.individual);
        }
      }
    });
    return compact(issues);
  },
};
