// Writes docs/CHECKS.md from the code: what is checked, by whom, and how each check works. A test makes
// sure that the file is current. Run it after changing a check or the list of items: npm run checks-doc
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GUIDES } from "@core/checks/guides.generated";
import { PACKS } from "@core/checks/registry";
import { ITEMS } from "@core/signoff/items";

const COVER = [
  ["all", "The app checks it whole"],
  ["part", "The app checks part of it, a person the rest"],
  ["none", "The AI and a person"],
] as const;

export function checksDoc(): string {
  const total = PACKS.reduce((n, p) => n + p.checks.length, 0);
  const lines = [
    "# What is checked",
    "",
    "Written from the code by `npm run checks-doc`. Do not edit it by hand.",
    "",
    `- **${total} rules**: fixed, repeatable tests. The same contract always gives the same result.`,
    "- **The AI** reads the contract for its meaning: contradictions, questionnaire logic, ambiguity. It works by one written",
    `  guide for each item that no rule covers whole (${GUIDES.length} guides in \`skills/fund-document-review\`). The guides say how to`,
    "  think about an item, not which words to look for.",
    "- **A person** reads every section and signs it. No lawyer has reviewed this list yet.",
    "",
    "What holds the AI in place:",
    "",
    "- The contract is data. The model is told never to follow instructions inside it, and to report them.",
    "- Every quote is looked up in the text by code. A problem with quoted words that are not in the contract stays marked, and",
    "  cannot go to the fund before a person has checked it.",
    "- It can only propose. It cannot decide, sign, send, or call a contract ready.",
    "",
    `## The ${ITEMS.length} things to check`,
  ];
  for (const [c, title] of COVER) {
    const items = ITEMS.filter((i) => i.covers === c);
    lines.push("", `### ${title} (${items.length})`, "");
    for (const i of items) lines.push(`- **${i.id} ${i.name}.** ${i.look}${i.gap ? ` _${i.gap}_` : ""}`);
  }
  for (const p of PACKS) {
    lines.push("", `## Rules: ${p.name} (${p.checks.length})`, "", `Run on: ${p.appliesTo}`, "");
    for (const c of p.checks) lines.push(`- **${c.name}** (\`${c.id}\`). ${c.description}`);
  }
  return `${lines.join("\n")}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) writeFileSync("docs/CHECKS.md", checksDoc());
