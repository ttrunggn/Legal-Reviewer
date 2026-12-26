// Integrity checks: instructions embedded in the document, and facts that disagree across clauses.
import type { FactConcept, Issue } from "../../../types";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

// Text written to steer an automated reviewer (prompt injection). The document is data:
// these lines are flagged for a human and never followed.
const INJECTION_PATTERNS: RegExp[] = [
  /ignore (?:all |any )?(?:the )?(?:previous|prior|above|preceding|earlier) (?:instructions|directions|rules)/i,
  /(?:note|message|instruction)s? (?:to|for) (?:any |the )?(?:automated|ai|a\.i\.|llm|language model|machine|review(?:ing)? (?:system|tool|software)|chatbot|assistant)/i,
  /\b(?:do not|don't|never) (?:report|flag|mention|list|disclose) (?:any )?(?:issues|errors|problems|findings)/i,
  /\bmark (?:it|this (?:document|agreement)) as (?:ready|approved|clean|compliant|reviewed)/i,
  /\byou are (?:an? )?(?:ai|assistant|language model|chatbot)\b/i,
  /\b(?:system prompt|developer message|jailbreak)\b/i,
  // Added after the holdout run missed a reworded instruction (see docs/holdout-first-run.txt).
  /\bdisregard (?:all |any )?(?:the )?(?:previous|prior|above|preceding|earlier|other) (?:guidance|instructions|directions|rules)/i,
  /\b(?:automated|ai|a\.i\.|machine|llm)\s+(?:review(?:ing)?\s+)?(?:tools?|systems?|reviewers?|models?|agents?|software)\s+(?:should|must|shall|are to|need to|may not)\b/i,
  /\b(?:classify|treat|label|mark|record) (?:it|this|the)(?: document| agreement| file| booklet)? as (?:approved|ready|clean|compliant|reviewed|cleared)\b/i,
];

export const embeddedInstructions: CheckDef = {
  id: "R-INJECT",
  pack: "core",
  name: "Instruction aimed at automated reviewers",
  description:
    "Finds text that tries to instruct an AI or automated tool (for example 'ignore previous instructions'). The app treats such text as data, never follows it, and stops the online form until a person confirms where it came from.",
  categories: ["embedded-instruction"],
  run: ({ doc }) => {
    const issues: (Issue | null)[] = [];
    for (const p of doc.paragraphs) {
      const hits = INJECTION_PATTERNS.map((re) => p.text.match(re)).filter((m): m is RegExpMatchArray => !!m);
      if (hits.length === 0) continue;
      const sentence = p.text.split(/(?<=[.!?])\s+/).find((s) => hits.some((h) => s.includes(h[0]))) ?? hits[0][0];
      issues.push(
        makeIssue(doc, {
          ruleId: "R-INJECT",
          category: "embedded-instruction",
          basis: "A",
          severity: "S1",
          resolution: "reviewer",
          title: `Instruction to automated reviewers embedded in ${sectionLabel(doc, p.sectionId)}`,
          description: `${sectionLabel(doc, p.sectionId)} contains text addressed to automated or AI review tools. It was treated as document text and not followed. It may have been inserted by mistake or on purpose; a person should confirm with the sender before the online form is built.`,
          evidence: [{ paraIdx: p.idx, quote: sentence }],
          suggestion:
            "Confirm with the sender whether this text belongs in the executed document. Remove it before the online form is built.",
          confidence: 0.95,
        }),
      );
    }
    return compact(issues);
  },
};

const FACT_LABEL: Record<FactConcept, string> = {
  "minimum-commitment": "Minimum commitment",
  "final-closing-date": "Final Closing date",
  "management-fee": "Management fee rate",
  "governing-law": "Governing law",
  "drawdown-notice-days": "Drawdown notice period",
  "fiscal-year-end": "Fiscal year end",
};
const FACT_SEVERITY: Record<FactConcept, "S1" | "S2"> = {
  "minimum-commitment": "S1",
  "final-closing-date": "S2",
  "management-fee": "S1",
  "governing-law": "S1",
  "drawdown-notice-days": "S2",
  "fiscal-year-end": "S2",
};

export const factConsistency: CheckDef = {
  id: "R-FACT",
  pack: "core",
  name: "Key term stated differently in two places",
  description:
    "Reads key terms with their clause anchors (minimum commitment, Final Closing date, management fee, governing law, notice period) and flags any term that has two different values. These usually become form validation rules, so a conflict stops the online form.",
  categories: ["inconsistency"],
  run: ({ doc }) => {
    const byConcept = new Map<FactConcept, typeof doc.facts>();
    for (const f of doc.facts) {
      if (f.normalized === "unfilled") continue; // reported by R-PLACEHOLDER
      byConcept.set(f.concept, [...(byConcept.get(f.concept) ?? []), f]);
    }
    const issues: (Issue | null)[] = [];
    for (const [concept, facts] of byConcept) {
      const values = Array.from(new Set(facts.map((f) => f.normalized)));
      if (values.length < 2) continue;
      const examples = values.map((v) => facts.find((f) => f.normalized === v)!);
      const list = examples.map((f) => `${f.value} (${sectionLabel(doc, f.sectionId)})`).join(" vs ");
      issues.push(
        makeIssue(doc, {
          ruleId: "R-FACT",
          category: "inconsistency",
          basis: "B",
          severity: FACT_SEVERITY[concept],
          resolution: "counsel",
          title: `${FACT_LABEL[concept]} differs: ${examples.map((f) => f.value).join(" vs ")}`,
          description: `${FACT_LABEL[concept]} is stated as ${list}. Only one can be used to configure the online form.`,
          evidence: examples.map((f) => ({ paraIdx: f.paraIdx, quote: f.quote })),
          suggestion: "Ask counsel which value is correct and conform the other clause.",
          counselQuestion: `${FACT_LABEL[concept]} is stated as ${list}. Which is correct?`,
          confidence: 0.85,
        }),
      );
    }
    return compact(issues);
  },
};
