// Subscription-document pack: checks that only make sense for a fund subscription package.
import type { Issue } from "../../../types";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

const COMPONENTS: { name: string; test: RegExp; why: string }[] = [
  {
    name: "Investor questionnaire",
    test: /investor questionnaire|questionnaire/i,
    why: "Investor eligibility answers drive the form's branching.",
  },
  {
    name: "AML/KYC requirements",
    test: /anti-money laundering|\bAML\b|\bKYC\b|know your customer/i,
    why: "AML/KYC documents must be collected for each investor type.",
  },
  {
    name: "Tax form (IRS Form W-9 / W-8)",
    test: /\bW-9\b|\bW-8|tax form|self-certification/i,
    why: "Tax forms are usually collected as part of the subscription.",
  },
  {
    name: "Signature page",
    test: /signature page|IN WITNESS WHEREOF|By:\s*_{3,}|Signature:\s*_{3,}/i,
    why: "The online form needs a signature block to reproduce.",
  },
  {
    name: "Investor eligibility representations",
    test: /accredited investor|qualified purchaser|qualified client|professional investor/i,
    why: "Eligibility representations determine who may invest.",
  },
];

export const packageCompleteness: CheckDef = {
  id: "S-PACKAGE",
  pack: "subscription",
  name: "Subscription package is complete",
  description:
    "Checks that the package contains the parts a subscription normally needs: investor questionnaire, AML/KYC requirements, tax form, signature page and eligibility representations.",
  categories: ["missing-component"],
  run: ({ doc }) => {
    const all = doc.paragraphs.map((p) => p.text).join("\n");
    const signatureSection = doc.sections.some((s) => /signature/i.test(s.title));
    return compact(
      COMPONENTS.filter(
        (c) =>
          !(c.name === "Signature page"
            ? signatureSection || /IN WITNESS WHEREOF|By:\s*_{3,}|Signature:\s*_{3,}/i.test(all)
            : c.test.test(all)),
      ).map((c) =>
        makeIssue(doc, {
          ruleId: "S-PACKAGE",
          category: "missing-component",
          basis: "A",
          severity: "S1",
          resolution: "counsel",
          title: `${c.name} not found in the package`,
          description: `${c.why} Nothing in this document looks like it. It may be in a separate file.`,
          evidence: [{ paraIdx: 0, quote: doc.paragraphs[0]?.text.slice(0, 60) ?? "" }],
          suggestion: `Confirm whether the ${c.name.toLowerCase()} is delivered separately; request it if not.`,
          counselQuestion: `We could not find the ${c.name.toLowerCase()} in the subscription package. Is it provided separately?`,
          confidence: 0.6,
          about: c.name,
        }),
      ),
    );
  },
};

export const qpConsistency: CheckDef = {
  id: "S-ELIGIBILITY",
  pack: "subscription",
  name: "Investor eligibility standard is consistent",
  description:
    "A fund that requires every investor to be a Qualified Purchaser cannot also accept investors who are only Accredited Investors. Flags documents that say both.",
  categories: ["inconsistency"],
  run: ({ doc }) => {
    const requireQP = doc.paragraphs.flatMap((p) =>
      Array.from(
        p.text.matchAll(
          /\b(?:each|every|all)\s+(?:Investor|investors|Limited Partners?)\s+(?:must|shall)\s+be\s+(?:a\s+)?Qualified Purchasers?\b/gi,
        ),
      ).map((m) => ({ p, q: m[0] })),
    );
    const allowAI = doc.paragraphs.flatMap((p) =>
      Array.from(p.text.matchAll(/\bAccredited Investor\s+or\s+(?:a\s+)?Qualified Purchaser\b/g)).map((m) => ({ p, q: m[0] })),
    );
    if (requireQP.length === 0 || allowAI.length === 0) return [];
    const a = allowAI[0];
    const r = requireQP[0];
    return compact([
      makeIssue(doc, {
        ruleId: "S-ELIGIBILITY",
        category: "inconsistency",
        basis: "B",
        severity: "S1",
        resolution: "counsel",
        title: "Eligibility standard conflicts: Accredited Investor or Qualified Purchaser vs Qualified Purchaser only",
        description: `${sectionLabel(doc, a.p.sectionId)} accepts "${a.q}", but ${sectionLabel(doc, r.p.sectionId)} says "${r.q}". Which investors the online form lets in depends on which rule applies.`,
        evidence: [
          { paraIdx: a.p.idx, quote: a.q },
          { paraIdx: r.p.idx, quote: r.q },
        ],
        suggestion: "Ask counsel which eligibility standard the fund relies on and conform both provisions.",
        counselQuestion: `${sectionLabel(doc, a.p.sectionId)} accepts an Accredited Investor or a Qualified Purchaser, while ${sectionLabel(doc, r.p.sectionId)} requires every investor to be a Qualified Purchaser. Which standard applies?`,
        confidence: 0.85,
      }),
    ]);
  },
};

export const amlCoverage: CheckDef = {
  id: "S-AML-COVERAGE",
  pack: "subscription",
  name: "AML/KYC list covers every investor type",
  description:
    "Each investor type the questionnaire offers (individual, entity, trust, partnership, ...) should have its own AML/KYC document list.",
  categories: ["missing-component"],
  run: ({ doc }) => {
    const types = ["Individual", "Entity", "Trust", "Partnership", "Corporation", "Fund of funds", "Benefit plan"];
    // Each offered type keeps its own evidence (the checkbox label), so two missing types are
    // reported as two issues and are not merged by de-duplication.
    const offered = new Map<string, { paraIdx: number; quote: string }>();
    for (const f of doc.formElements) {
      if (f.kind !== "checkbox") continue;
      const t = types.find((x) => f.label.toLowerCase().startsWith(x.toLowerCase()));
      if (
        t &&
        /type of investor|check one/i.test(doc.paragraphs[f.paraIdx].text + (doc.sections.find((s) => s.id === f.sectionId)?.title ?? ""))
      ) {
        if (!offered.has(t)) offered.set(t, { paraIdx: f.paraIdx, quote: t });
      }
    }
    if (offered.size === 0) return [];
    const amlParas = doc.paragraphs.filter(
      (p) =>
        /\bAML\b|anti-money laundering|KYC/i.test(
          (doc.sections.find((s) => s.id === p.sectionId?.split(" / ")[0])?.title ?? "") + " " + (p.sectionId ?? ""),
        ) || /\b(passport|certificate of (?:formation|incorporation)|beneficial owner)/i.test(p.text),
    );
    const amlText = amlParas.map((p) => p.text.toLowerCase()).join(" ");
    if (!amlText) return [];
    const issues: (Issue | null)[] = [];
    for (const [t, offeredAt] of offered) {
      // Match the word and its plural ("Entity" / "Entities", "Trust" / "Trusts").
      const stem = t.toLowerCase().replace(/y$/, "(?:y|ies)");
      if (new RegExp(`\\b${stem}s?\\b`).test(amlText)) continue;
      issues.push(
        makeIssue(doc, {
          ruleId: "S-AML-COVERAGE",
          category: "missing-component",
          basis: "A",
          severity: "S1",
          resolution: "counsel",
          title: `No AML/KYC document list for "${t}" investors`,
          description: `The questionnaire lets an investor choose "${t}", but the AML/KYC requirements do not say which documents such an investor must provide.`,
          evidence: [offeredAt],
          suggestion: `Ask counsel for the AML/KYC document list for ${t.toLowerCase()} investors.`,
          counselQuestion: `Which AML/KYC documents are required from ${t.toLowerCase()} investors?`,
        }),
      );
    }
    return compact(issues);
  },
};
