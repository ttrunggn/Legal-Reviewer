// Investor path simulation (subscription pack). Idea learned from Carta, which tests its forms
// with simulated investors before real investors see them.
//
// For every investor type the questionnaire offers (Individual, Entity, Trust, ...) and every
// answer to the yes/no questions that the routing depends on, the app follows the questionnaire's
// own instructions ("If the Investor is an individual, complete Part B and Part D") and records
// where that investor is sent. It then flags paths that cannot be right:
//   - an investor sent to a part written for another type of investor;
//   - an investor told they are not eligible but then told to continue or sign;
//   - an investor type that is offered but given no instructions while other types are.
// Instructions that point to a part or question that does not exist are shown on the path; the
// reference check (R-XREF) already reports them as findings, so they are not reported twice.
import type { DocModel, InvestorPath, Issue, PathStep } from "../../../types";
import { compact, makeIssue, type CheckDef } from "../../util";

const TYPES = ["Individual", "Entity", "Trust", "Partnership", "Corporation", "Fund of funds", "Benefit plan"];
const typeRe = (t: string) => new RegExp(`\\b${t.toLowerCase().replace(/y$/, "(?:y|ies)")}s?\\b`, "i");
const INELIGIBLE = /\b(?:not eligible|ineligible|does not qualify|do not qualify|may not invest|cannot invest)\b/i;
const STOP =
  /\b(?:stop|do not (?:continue|proceed|sign|complete)|must not (?:continue|sign)|may not (?:continue|sign)|return (?:this|the) questionnaire unsigned)\b/i;

interface Unit {
  id: string;
  label: string;
  title: string;
  paraIdx: number;
}
interface YesNo {
  key: string;
  text: string;
  paraIdx: number;
}
interface Route {
  paraIdx: number;
  sentence: string;
  types: string[]; // investor types the condition names (empty = any type)
  answers: Record<string, "Yes" | "No">; // yes/no answers the condition needs
  ineligible: boolean;
  steps: Omit<PathStep, "exists" | "title" | "problem">[];
}

// Split on sentence ends, and after a check box ("[ ] Entity If the Investor ...", as PDFs join lines).
const sentencesOf = (text: string) =>
  text
    .split(/(?<=[.;\]])\s+(?=[A-Z])|(?<=\[\s?\]\s?\w+)\s+(?=If\s)/)
    .map((s) => s.trim())
    .filter(Boolean);

function questionnaireScope(doc: DocModel) {
  const roots = doc.sections.filter((s) => !s.parentId && /questionnaire/i.test(s.title)).map((s) => s.id);
  if (roots.length === 0) return null;
  const inScope = (sectionId: string | null) => !!sectionId && roots.includes(sectionId.split(" / ")[0]);
  const paras = doc.paragraphs.filter((p) => inScope(p.sectionId));
  const parts: Unit[] = doc.sections
    .filter((s) => s.kind === "part" && inScope(s.id))
    .map((s) => ({ id: s.id, label: `Part ${s.number}`, title: s.title, paraIdx: s.paraIdx }));
  const questions: Unit[] = paras.flatMap((p) => {
    const m = p.text.match(/^Question\s+(\d+)[.:)]\s*(.*)$/);
    return m ? [{ id: `Question ${m[1]}`, label: `Question ${m[1]}`, title: m[2].slice(0, 80), paraIdx: p.idx }] : [];
  });
  return { paras, parts, questions };
}

function parseTargets(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(Part|Question)\s+([A-Z0-9]+)((?:\s*(?:,|and|or)\s*(?:(?:Part|Question)\s+)?[A-Z0-9]+\b)*)/g)) {
    out.push(`${m[1]} ${m[2]}`);
    for (const x of m[3].matchAll(/(?:(Part|Question)\s+)?([A-Z0-9]+)\b/g))
      if (!/^(and|or)$/i.test(x[2])) out.push(`${x[1] ?? m[1]} ${x[2]}`);
  }
  return out;
}

export function simulateInvestorPaths(doc: DocModel): { paths: InvestorPath[]; issues: Issue[] } {
  const scope = questionnaireScope(doc);
  if (!scope) return { paths: [], issues: [] };
  const { paras, parts, questions } = scope;
  const units = [...parts, ...questions];
  const findUnit = (target: string) => units.find((u) => u.label.toLowerCase() === target.toLowerCase());

  // Investor types offered: check boxes on a "type of investor / check one" line.
  const types: string[] = [];
  let typeParaIdx = -1;
  for (const f of doc.formElements) {
    if (f.kind !== "checkbox" || !paras.some((p) => p.idx === f.paraIdx)) continue;
    if (!/type of investor|check one/i.test(doc.paragraphs[f.paraIdx].text)) continue;
    const t = TYPES.find((x) => f.label.toLowerCase().startsWith(x.toLowerCase()));
    if (t && !types.includes(t)) {
      types.push(t);
      typeParaIdx = f.paraIdx;
    }
  }
  if (types.length === 0) return { paths: [], issues: [] };

  // Yes/no questions, keyed by "Question N" or by the part they sit in.
  const yesNo: YesNo[] = paras
    .filter((p) => /\[\s?\]\s*Yes\s*\[\s?\]\s*No/i.test(p.text))
    .map((p) => {
      const q = p.text.match(/^Question\s+(\d+)/);
      return { key: q ? `Question ${q[1]}` : (p.sectionId ?? `paragraph ${p.idx}`), text: p.text, paraIdx: p.idx };
    });

  // Routing instructions: sentences that start with "If".
  const routes: Route[] = [];
  for (const p of paras) {
    for (const sentence of sentencesOf(p.text.replace(/^Question\s+\d+[.:)]\s*/, ""))) {
      const m = sentence.match(/^If\s+(.+?),\s*(.+)$/i);
      if (!m) continue;
      const [, cond, rest] = m;
      const answers: Record<string, "Yes" | "No"> = {};
      const answered = cond.match(/answered\s+["“]?(Yes|No)["”]?\s+to\s+(Question\s+\d+)/i);
      if (answered) answers[answered[2].replace(/\s+/, " ")] = answered[1][0].toUpperCase() === "Y" ? "Yes" : "No";
      const types_ = types.filter((t) => typeRe(t).test(cond));
      if (!answered) {
        // "If the Investor is (not) a benefit plan investor": match a yes/no question by its words.
        const negated = /\b(?:is not|are not|isn't|aren't|does not|do not)\b/i.test(cond);
        const phrase = cond
          .replace(/^(?:the\s+)?(?:Investor|Subscriber|you)\s+(?:is|are|does|do)\s+(?:not\s+)?(?:an?\s+)?/i, "")
          .trim()
          .toLowerCase();
        const yn = phrase.length > 3 ? yesNo.find((q) => q.text.toLowerCase().includes(phrase)) : undefined;
        if (yn && types_.length === 0) answers[yn.key] = negated ? "No" : "Yes";
      }
      const steps: Route["steps"] = [];
      for (const a of rest.matchAll(
        /\b([Cc]omplete|[Ss]kip|[Pp]roceed to|[Cc]ontinue to|[Gg]o to|[Tt]urn to)\s+((?:(?:Part|Question)\s+[A-Z0-9]+)(?:\s*(?:,|and|or)\s*(?:(?:Part|Question)\s+)?[A-Z0-9]+\b)*)/g,
      )) {
        const action = a[1].toLowerCase() === "complete" ? "complete" : a[1].toLowerCase() === "skip" ? "skip" : "go-to";
        for (const target of parseTargets(a[2])) steps.push({ action, target, paraIdx: p.idx });
      }
      if (/\bsign\b/i.test(rest) && !STOP.test(rest)) steps.push({ action: "sign", target: "signature page", paraIdx: p.idx });
      if (STOP.test(rest)) steps.push({ action: "stop", target: "end of questionnaire", paraIdx: p.idx });
      if (steps.length) routes.push({ paraIdx: p.idx, sentence, types: types_, answers, ineligible: INELIGIBLE.test(sentence), steps });
    }
  }

  // Personas: every investor type x every combination of the yes/no answers the routing uses.
  const keys = Array.from(new Set(routes.flatMap((r) => Object.keys(r.answers)))).slice(0, 3);
  const combos: Record<string, "Yes" | "No">[] = [{}];
  for (const k of keys) {
    const next: Record<string, "Yes" | "No">[] = [];
    for (const c of combos) for (const v of ["Yes", "No"] as const) next.push({ ...c, [k]: v });
    combos.splice(0, combos.length, ...next);
  }
  const answerLabel = (k: string) => {
    const q = yesNo.find((x) => x.key === k);
    const words = q?.text
      .replace(/^Question\s+\d+[.:)]\s*/, "")
      .replace(/\[\s?\].*$/, "")
      .replace(/\?\s*$/, "")
      .trim();
    return words && words.length < 70 ? words : k;
  };

  const anyTypeRouted = routes.some((r) => r.types.length > 0);
  const amlText = doc.paragraphs
    .filter((p) =>
      /\bAML\b|anti-money laundering|KYC/i.test(
        `${p.sectionId ?? ""} ${doc.sections.find((s) => s.id === p.sectionId?.split(" / ")[0])?.title ?? ""}`,
      ),
    )
    .map((p) => p.text)
    .join(" ");
  const taxFormReferenced = doc.paragraphs.some((p) => /\bW-?9\b|\bW-?8/i.test(p.text));

  const paths: InvestorPath[] = [];
  const problems = new Map<
    string,
    { kind: "audience" | "ineligible" | "no-route"; route?: Route; step?: PathStep; type: string; personas: string[] }
  >();
  const note = (
    key: string,
    v: { kind: "audience" | "ineligible" | "no-route"; route?: Route; step?: PathStep; type: string },
    persona: string,
  ) => {
    const cur = problems.get(key) ?? { ...v, personas: [] };
    cur.personas.push(persona);
    problems.set(key, cur);
  };

  for (const type of types) {
    for (const answers of combos) {
      const persona = [type, ...keys.map((k) => `${answerLabel(k)}: ${answers[k]}`)].join(", ");
      const pathProblems: string[] = [];
      const steps: PathStep[] = [];
      const applies = (r: Route) =>
        (r.types.length === 0 || r.types.includes(type)) && Object.entries(r.answers).every(([k, v]) => answers[k] === v);
      for (const r of routes.filter(applies)) {
        for (const s of r.steps) {
          const unit = s.action === "sign" || s.action === "stop" ? undefined : findUnit(s.target);
          const step: PathStep = { ...s, title: unit?.title, exists: s.action === "sign" || s.action === "stop" || !!unit };
          if (!step.exists) step.problem = `${s.target} does not exist in the questionnaire.`;
          if (unit && s.action === "complete") {
            const other =
              types.find((t) => t !== type && typeRe(t).test(unit.title)) ??
              TYPES.find((t) => t !== type && typeRe(t).test(unit.title) && !typeRe(type).test(unit.title));
            if (other && !typeRe(type).test(unit.title)) {
              step.problem = `${type} investors are sent to ${unit.label}, which is for ${other.toLowerCase()} investors.`;
              note(`audience|${r.paraIdx}|${type}`, { kind: "audience", route: r, step, type }, persona);
            }
          }
          if (r.ineligible && (s.action === "go-to" || s.action === "sign" || s.action === "complete")) {
            step.problem = "An investor told they are not eligible is sent on instead of stopping.";
            note(`ineligible|${r.paraIdx}`, { kind: "ineligible", route: r, step, type }, persona);
          }
          if (step.problem) pathProblems.push(step.problem);
          steps.push(step);
        }
      }
      if (anyTypeRouted && !routes.some((r) => r.types.includes(type))) {
        pathProblems.push(`No instructions tell ${type.toLowerCase()} investors which parts to complete.`);
        note(`no-route|${type}`, { kind: "no-route", type }, persona);
      }
      paths.push({
        persona,
        investorType: type,
        answers,
        steps,
        amlListed: typeRe(type).test(amlText),
        taxFormReferenced,
        problems: pathProblems,
      });
    }
  }

  const issues: (Issue | null)[] = [];
  for (const pr of problems.values()) {
    const who =
      pr.personas.length > 1
        ? `${pr.personas.length} simulated investors (${pr.type.toLowerCase()})`
        : `the simulated investor "${pr.personas[0]}"`;
    if (pr.kind === "audience" && pr.route && pr.step) {
      const unit = findUnit(pr.step.target)!;
      issues.push(
        makeIssue(doc, {
          ruleId: "S-PATHS",
          category: "logic",
          basis: "B",
          severity: "S1",
          resolution: "counsel",
          title: `Questionnaire sends ${pr.type.toLowerCase()} investors to ${unit.label} (${unit.title})`,
          description: `Following the questionnaire's own instructions, ${who} ${pr.personas.length > 1 ? "are" : "is"} told to complete ${unit.label}, whose heading is "${unit.title}". Either the instruction or the heading is wrong, so the online form cannot be built from it as written.`,
          evidence: [
            { paraIdx: pr.route.paraIdx, quote: pr.route.sentence },
            { paraIdx: unit.paraIdx, quote: unit.title },
          ],
          suggestion: `Confirm which part ${pr.type.toLowerCase()} investors must complete and correct the routing instruction or the part heading.`,
          counselQuestion: `Which part of the questionnaire should ${pr.type.toLowerCase()} investors complete? The instruction sends them to ${unit.label}, which is headed "${unit.title}".`,
        }),
      );
    } else if (pr.kind === "ineligible" && pr.route) {
      issues.push(
        makeIssue(doc, {
          ruleId: "S-PATHS",
          category: "logic",
          basis: "B",
          severity: "S1",
          resolution: "counsel",
          title: "Questionnaire tells ineligible investors to continue instead of stopping",
          description: `The instruction says the investor is not eligible, then sends them on (${pr.route.steps.map((s) => (s.action === "sign" ? "sign" : `${s.action.replace("-", " ")} ${s.target}`)).join(", ")}). A form built from this would let an ineligible investor complete and sign.`,
          evidence: [{ paraIdx: pr.route.paraIdx, quote: pr.route.sentence }],
          suggestion: "Confirm what an ineligible investor should do (normally stop and contact the fund) and correct the instruction.",
          counselQuestion:
            "What should an investor who is not eligible do at this point: stop, or continue? The instruction currently tells them to continue and sign.",
        }),
      );
    } else if (pr.kind === "no-route" && typeParaIdx >= 0) {
      issues.push(
        makeIssue(doc, {
          ruleId: "S-PATHS",
          category: "logic",
          basis: "A",
          severity: "S2",
          resolution: "reviewer",
          title: `No questionnaire instructions for ${pr.type.toLowerCase()} investors`,
          description: `The questionnaire offers "${pr.type}" as an investor type and tells other types which parts to complete, but gives ${pr.type.toLowerCase()} investors no instructions.`,
          evidence: [{ paraIdx: typeParaIdx, quote: pr.type }],
          suggestion: `Add an instruction saying which parts ${pr.type.toLowerCase()} investors must complete.`,
        }),
      );
    }
  }
  return { paths, issues: compact(issues) };
}

export const investorPaths: CheckDef = {
  id: "S-PATHS",
  pack: "subscription",
  name: "Investor path simulation",
  description:
    "Simulates each investor type (and each answer to the yes/no questions the routing depends on) walking through the questionnaire, following its own instructions. Flags investors sent to a part written for another investor type, ineligible investors told to continue, and investor types given no instructions.",
  categories: ["logic"],
  run: ({ doc }) => simulateInvestorPaths(doc).issues,
};
