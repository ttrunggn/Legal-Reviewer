// The questions an investor answers: instructions that do not fit the answers, boxes that do not cover
// every case, and a form that has to be completed and is not in the file.
import { sentences } from "../../../parse/facts";
import type { DocModel, Issue, Paragraph } from "../../../types";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";
import { contentWords } from "../core/agreement";
import { EITHER, isOption, loneEither } from "../core/options";

const MARK = String.raw`(?:check|tick|mark|select|initial|place an? ["“']?[xX✓]["”']?|circle|choose)`;
const ALL_THAT_APPLY = new RegExp(
  String.raw`\b${MARK}(?:\s*(?:or|/|and)\s*\w+)?\b[^.:]{0,40}?\b(?:all|each|every|any)\b[^.:]{0,40}?\b(?:appl(?:y|ies|icable)|relevant|appropriate|true)\b`,
  "i",
);
const ONLY_ONE = new RegExp(
  String.raw`\b${MARK}\b[^.:]{0,20}?\b(?:only one|one only|one box|a single|one of the following)\b(?![^.:]{0,40}\b(?:each|every|per)\b)`,
  "i",
);
const TWO_WAY =
  /(?:\btrue\b[\s._…☐□oO\[\]()/|–—-]{1,60}\bfalse\b|\byes\b[\s._…☐□oO\[\]()/|–—-]{1,60}\bno\b)|(?:[☐□]|\[\s?\])\s*(?:true|yes)\b[^a-z]{0,30}(?:[☐□]|\[\s?\])\s*(?:false|no)\b/i;
const BOX = /☐|□|\[\s{0,3}\]|\(\s{1,3}\)|_{3,}|\binitials?(?:\s+here)?\b\s*:?\s*_*$/i;
const BOXES = /☐|□|\[\s{0,3}\]|_{3,}|\binitials? here\b/gi; // several can stand in one paragraph of a PDF
const END = /\bsignature page\b|^IN WITNESS\b/i;
const HEAD = /^(?:ANNEX|EXHIBIT|SCHEDULE|APPENDIX|ARTICLE|PART)\s+[A-Z\d]/i;

// An introduction to a list of things to mark: "Mark what applies. The Investor is:"
const INTRO = new RegExp(
  String.raw`\b(?:${MARK}(?:ing|ed)?|initial(?:l?ing|s)|ticking|checking|marking|selecting|indicat(?:e|ing))\b[^.]{0,200}(?::\s*$|\b(?:below|following)\b[^.:]{0,40}[.:]\s*$)`,
  "i",
);
// It says how many to mark, or what to do when nothing fits.
const HOW_MANY =
  /\b(?:one|only|single|all|each|every|any|either|both|at least|as many|as applicable|if applicable|applicable|appl(?:y|ies)|appropriate|more than|none|not applicable|n\/a|leave (?:it |them |the \w+ )?blank|otherwise)\b/i;
const NO_STATUS = /^\W*(?:none of the (?:above|foregoing|following)|not applicable|n\/a|other\b|none\b)/i;

const NEGATIVE = /\b(?:not|none|no|neither|never|nor)\b/i;

function opposites(doc: DocModel): (Issue | null)[] {
  const out: (Issue | null)[] = [];
  const options = doc.paragraphs.filter((p) => isOption(doc, p) && p.text.length < 700);
  for (const p of options) {
    for (const quote of loneEither(p.text))
      out.push(
        makeIssue(doc, {
          ruleId: "S-ANSWERS",
          category: "logic",
          basis: "B",
          severity: "S1",
          resolution: "counsel",
          title: `A box is missing words: "${quote.slice(0, 60)}"`,
          description: `${sectionLabel(doc, p.sectionId)} has a box that says "${quote}" but gives no "or". An investor in the missing case has no box to tick, so the question cannot be built.`,
          evidence: [{ paraIdx: p.idx, quote }],
          suggestion: "Ask counsel for the full wording of this box.",
          counselQuestion: `${sectionLabel(doc, p.sectionId)}: the box says "${quote}" with no second choice. What is the missing alternative?`,
          confidence: 0.85,
        }),
      );
    // The next box says the opposite and leaves out one of the things the first one names.
    const next = options.find((x) => x.idx > p.idx && x.idx <= p.idx + 2);
    if (!next || EITHER.test(p.text) !== EITHER.test(next.text) || loneEither(p.text).length + loneEither(next.text).length > 0) continue;
    const [no, yes] = NEGATIVE.test(p.text) ? [p, next] : [next, p];
    if (!NEGATIVE.test(no.text) || NEGATIVE.test(yes.text)) continue;
    // "not A or B", "neither A nor B is ...": the two things the first box denies.
    const pair = no.text.match(
      /([\w’'-]+(?:\s+[\w’'-]+){0,3})\s+(?:or|nor)\s+([^.;]+?)(?=\s+(?:is|are|was|were|has|have|will|shall|does|do)\b(?!\s+(?:acting|acquiring|subscribing|made))|[.;,]|$)/i,
    );
    if (!pair) continue;
    const said = contentWords(yes.text);
    const [left, right] = [pair[1].split(/\s+/).slice(-3).join(" "), pair[2]];
    const share = (w: Set<string>) => (w.size === 0 ? 0 : [...w].filter((x) => !said.has(x)).length / w.size);
    const gone = (x: string) => share(contentWords(x)) >= 0.6;
    const all = contentWords(no.text);
    const shared = [...said].filter((w) => all.has(w)).length / Math.max(1, said.size);
    if (shared < 0.6 || gone(left) === gone(right)) continue;
    const missing = (gone(left) ? left : right).trim();
    out.push(
      makeIssue(doc, {
        ruleId: "S-ANSWERS",
        category: "logic",
        basis: "B",
        severity: "S1",
        resolution: "counsel",
        title: `Two boxes that should be opposites do not match: one names "${missing}", the other does not`,
        description: `${sectionLabel(doc, no.sectionId)}: one box denies "${pair[0].trim()}", and the box for everyone else leaves out "${missing}". An investor in that case has no box to tick.`,
        evidence: [
          { paraIdx: yes.idx, quote: yes.text.slice(0, 200) },
          { paraIdx: no.idx, quote: pair[0].trim() },
        ],
        suggestion: "Ask counsel for the full wording of both boxes.",
        counselQuestion: `Should the second box also name "${missing}"?`,
        confidence: 0.7,
      }),
    );
  }
  return out;
}

export const answers: CheckDef = {
  id: "S-ANSWERS",
  pack: "subscription",
  name: "Questions that cannot be answered as asked",
  description:
    "Looks at the instructions above boxes and initials: “check all that apply” over statements that each need a true or false, a list of statuses that never says what to do when none or several fit, and two boxes that should be opposites with words missing from one.",
  categories: ["logic"],
  run: ({ doc }) => {
    const out: (Issue | null)[] = [...opposites(doc)];
    const ps = doc.paragraphs;
    const block = (p: Paragraph, max: number) => {
      const next: Paragraph[] = [];
      for (let i = p.idx + 1; i < ps.length && next.length < max; i++) {
        if (
          HEAD.test(ps[i].text) ||
          END.test(ps[i].text) ||
          ALL_THAT_APPLY.test(ps[i].text) ||
          ONLY_ONE.test(ps[i].text) ||
          INTRO.test(ps[i].text)
        )
          break;
        next.push(ps[i]);
      }
      return next;
    };
    for (const p of ps) {
      const one = p.text.match(ONLY_ONE);
      // "For each question below, tick one box only" fits a Yes and a No for every question.
      const perItem = !!one && /\b(?:each|every|per)\b/i.test(sentences(p.text).find((x) => x.includes(one[0])) ?? "");
      const said = p.text.match(ALL_THAT_APPLY) ?? (perItem ? null : one);
      if (said) {
        const after = block(p, 24);
        const i = after.findIndex((x) => TWO_WAY.test(x.text));
        // A box of its own before the first True / False: the instruction is about those boxes.
        const two = after.filter((x) => TWO_WAY.test(x.text));
        const plain = i > 0 && after.slice(0, i).some((x) => BOX.test(x.text) && !TWO_WAY.test(x.text));
        const own = TWO_WAY.test(p.text);
        if (i !== -1 && !plain && !own && (ALL_THAT_APPLY.test(p.text) || two.length > 1)) {
          const pair = two[0].text.match(TWO_WAY)![0];
          const kind = /true/i.test(pair) ? "True or False" : "Yes or No";
          out.push(
            makeIssue(doc, {
              ruleId: "S-ANSWERS",
              category: "logic",
              basis: "B",
              severity: "S2",
              resolution: "counsel",
              title: `"${said[0]}" stands above statements that each need ${kind}`,
              description: `${sectionLabel(doc, p.sectionId)} tells the investor to "${said[0]}", but each statement under it has its own ${kind} answer. An investor who follows the instruction leaves statements unanswered.`,
              evidence: [
                { paraIdx: p.idx, quote: said[0] },
                { paraIdx: two[0].idx, quote: pair },
              ],
              suggestion: `Ask the fund to change the instruction to "answer each statement ${kind}".`,
              counselQuestion: `Must every statement in ${sectionLabel(doc, p.sectionId)} be answered ${kind}?`,
              confidence: 0.8,
            }),
          );
        }
      }
      const intro = p.text.match(INTRO);
      if (intro && !said && !/\bthis box\b/i.test(intro[0])) {
        const sentence = sentences(p.text).at(-1) ?? p.text;
        const list = block(p, 40);
        const marks = list.filter((x) => BOX.test(x.text));
        const count = list.reduce((n, x) => n + Math.max(Number(BOX.test(x.text)), (x.text.match(BOXES) ?? []).length), 0);
        const before = ps[p.idx - 1]?.text ?? "";
        const end = list.at(-1)?.text ?? "";
        const told =
          HOW_MANY.test(sentence.replace(/\ba\/an\b/gi, "")) ||
          (/\b(?:box|initial|check|tick|mark|appl)/i.test(before) && HOW_MANY.test(before)) ||
          list.some(
            (x) =>
              NO_STATUS.test(x.text) ||
              (!BOX.test(x.text) &&
                /\b(?:if|where)\b[^.]{0,60}\b(?:none|no (?:box|status|category)|more than one|several|not applicable)\b/i.test(x.text)),
          ) ||
          TWO_WAY.test(end);
        if (count >= 3 && !marks.some((x) => TWO_WAY.test(x.text)) && !told)
          out.push(
            makeIssue(doc, {
              ruleId: "S-ANSWERS",
              category: "logic",
              basis: "B",
              severity: "S2",
              resolution: "counsel",
              title: `A list of ${count} boxes does not say what to do when none fits, or several do`,
              description: `${sectionLabel(doc, p.sectionId)} asks the investor to mark a status from a list, with no instruction for an investor with no status on it or with more than one. An empty line can mean "no" or "forgotten", so the form cannot tell a finished answer from a missing one.`,
              evidence: [{ paraIdx: p.idx, quote: sentence.length > 200 ? sentence.slice(-200).replace(/^\S*\s/, "") : sentence }],
              suggestion: "Ask the fund to add “mark all that apply” and a “none of these” choice.",
              counselQuestion: "What should an investor do when none of the statuses applies, or more than one does?",
              confidence: 0.7,
            }),
          );
      }
    }
    return compact(out);
  },
};

// ---------- a form to complete that is not in the file ----------

const HAND_OVER = /\b(?:complete|completing|completed|fill (?:in|out)|execute|submit|furnish|deliver|provide|return)\b/i;
const FORM =
  /\b(?:an?|the|its|such)\s+((?:(?:Rule\s+)?[A-Z\d][\w().’'&/-]*\s+|(?:duly|properly|fully|completed|executed|signed|certified|supplemental|additional|separate|new|beneficial|ownership|owner|investor|disclosure|status|suitability|eligibility|affiliate|regulatory|source|of|funds|wealth)\s+){1,7})(supplement|questionnaire|addendum|rider|form|Supplement|Questionnaire|Addendum|Rider|Form|Certificate|Declaration|Self-Certification|Undertaking|Affidavit|Confirmation)\b/g;
// Where the form comes from, or that it is a public one.
const HAS_SOURCE =
  /\b(?:attached|annexed|enclosed|appended|set (?:forth|out) (?:in|on|as)|in the form (?:of|set|provided|prescribed|attached)|form (?:of which|prescribed|provided)|provided by|supplied by|furnished by|made available|available (?:from|at|on|upon)|upon request|on request|obtain(?:ed|able)?|under separate cover|will (?:be (?:sent|provided|supplied|furnished|made)|send|provide|supply|furnish)|(?:to|shall) be (?:sent|provided|supplied|furnished) (?:by|to)|portal|website|in (?:Annex|Exhibit|Schedule|Appendix)|Annex|Exhibit|Schedule|Appendix|(?:acceptable|satisfactory) to|as the [A-Z]\w+(?: \w+)? may|IRS|Internal Revenue|W-?[89]|Treasury|SEC\b|Commission)\b/i;

export const formsToComplete: CheckDef = {
  id: "S-FORM",
  pack: "subscription",
  name: "A form to complete that is not in the file",
  description:
    "Finds a supplement, questionnaire or form that the investor has to complete, that has no page in the file, and that nobody says will come later.",
  categories: ["missing-attachment"],
  run: ({ doc }) => {
    const titles = [
      ...doc.sections.map((s) => s.title),
      ...doc.paragraphs.filter((p) => p.text.length <= 120 && !/[.;,:]$/.test(p.text)).map((p) => p.text),
    ].map(contentWords);
    const all = doc.paragraphs.map((p) => p.text);
    const seen = new Set<string>();
    return compact(
      doc.paragraphs.flatMap((p) =>
        sentences(p.text).flatMap((s) =>
          Array.from(s.matchAll(FORM), (m) => {
            const before = s.slice(Math.max(0, m.index - 110), m.index);
            if (!HAND_OVER.test(before)) return null;
            const name = `${m[1].trim()} ${m[2]}`.replace(/^(?:(?:duly|properly|fully|completed|executed|signed|certified)\s+)+/, "");
            const near = s.slice(m.index, m.index + m[0].length + 160);
            if (
              HAS_SOURCE.test(near) ||
              HAS_SOURCE.test(before.slice(-40)) ||
              /^(?:signature|subscription|counterpart|transfer)\b/i.test(name)
            )
              return null;
            const words = contentWords(name);
            if (words.size < 2 || titles.some((t) => [...words].every((w) => t.has(w)))) return null;
            // Another sentence says where it comes from.
            const again = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            if (all.some((t) => sentences(t).some((x) => x !== s && again.test(x) && HAS_SOURCE.test(x)))) return null;
            if (seen.has(name.toLowerCase())) return null;
            seen.add(name.toLowerCase());
            const at = sectionLabel(doc, p.sectionId);
            return makeIssue(doc, {
              ruleId: "S-FORM",
              category: "missing-attachment",
              basis: "B",
              severity: "S2",
              resolution: "counsel",
              title: `${name} has to be completed and is not in the file`,
              description: `${at} makes the investor complete "${name}". The file has no such page, and nothing says that it comes separately.`,
              evidence: [{ paraIdx: p.idx, quote: m[0] }],
              suggestion: `Ask the fund for ${name}, or for a line that says when it is sent.`,
              counselQuestion: `${at} asks the investor to complete "${name}". Please send it, or say when it is provided.`,
              confidence: 0.75,
            });
          }),
        ),
      ),
    );
  },
};
