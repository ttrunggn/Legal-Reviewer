// The signature pages: somebody who has to sign and finds no place to do it.
import { readingSections } from "../../../signoff/sections";
import { sentences } from "../../../parse/facts";
import type { DocModel, Issue, Paragraph } from "../../../types";
import { compact, makeIssue, sectionLabel, type CheckDef } from "../../util";

const JOINT =
  /\b(?:joint (?:investors?|tenants?|tenancy|subscribers?|holders?|owners?|purchasers?)|jointly held|tenants in common|tenants by the entirety|(?:two|2) or more (?:persons|individuals|investors|subscribers)|subscribe (?:jointly|together))\b/i;
const SECOND_LINE =
  /\b(?:additional|joint|second|co-?)[\s-]*(?:investor|subscriber|holder|owner|tenant|purchaser|signature|signer)|\bif (?:held )?joint|\bspouse/i;
const INVESTOR_LINE = /\bsignature\b[^_\n]{0,40}:?\s*_{3,}|\bBy:\s*_{3,}/gi;
const MAY_REJECT =
  /\baccept(?:ance)?\b[^.;]{0,40}\b(?:or|and)\b[^.;]{0,20}\breject|\breject(?:ion)?\b[^.;]{0,40}\b(?:or|and)\b[^.;]{0,20}\baccept|\baccept(?:s|ed)?\s+(?:this|the|any|each)\s+subscription/i;
// Acceptance by a separate letter needs no block on the page.
const BY_NOTICE = /\b(?:notif|written notice|in writing)[^.;]{0,80}\baccept|\baccept[^.;]{0,80}\b(?:notif|written notice|in writing)/i;
const ACCEPTED = /\baccept(?:s|ed|ance)?\b|\bGeneral Partner\b[^.]{0,60}\bBy\b|\bBy:[^.]{0,60}\bGeneral Partner\b/i;

const IN_PART =
  /\b(?:in whole or (?:in )?part|(?:fewer|less|smaller|lower)\b[^.;]{0,40}\bthan (?:(?:it|the \w+|they) (?:has|have|had) )?(?:applied for|requested|subscribed(?: for)?|sought)|scale[sd]? (?:back|down)|in full or (?:in )?part|all or (?:any )?(?:a )?(?:part|portion)|any (?:part|portion)|(?:a |any )?(?:lesser|smaller|lower|reduced) (?:amount|commitment|subscription|number))\b/i;
const ASKED_AMOUNT =
  /\b(?:amount|commitment|subscription|interests?|units|shares)\b[^.;_$]{0,40}\b(?:applied for|requested|subscribed(?: for)?|sought)\b|\b(?:requested|proposed|desired|total)\s+(?:capital\s+)?(?:commitment|subscription|investment|amount)\b|\b(?:capital commitment|subscription amount|commitment amount|amount of (?:the )?(?:capital )?(?:commitment|subscription|investment)|commitment)\b[^.;]{0,30}(?::|_{2,}|\$)/i;
const TAKEN_AMOUNT =
  /\b(?:number|amount|shares|units|interests?|commitment)\b[^.;]{0,40}\b(?:allotted|allocated|approved|issued)\b|\b(?:allotted|allocated|approved for)\b[^.;]{0,40}(?:\b(?:shares|units|amount|commitment)\b|_{3,})|\baccept(?:s|ed|ance)?\b[^.;]{0,80}(?:\bamount\b|\bcommitment\b|\bto the extent\b|\$|_{3,})|\b(?:amount|commitment|subscription)\b[^.;]{0,40}\baccept(?:ed|ance)\b/i;
// The accepted amount is recorded somewhere else, and the text says where.
const AMOUNT_BY_NOTICE =
  /\b(?:notif\w+|notice|confirm\w*|letter|statement|countersign\w*|register|schedule)\b[^.;]{0,120}\b(?:accepted (?:amount|commitment|subscription)|amount (?:so |that (?:is|was|has been) )?accepted|(?:amount|portion|part)\b[^.;]{0,50}\baccepted|accepted (?:part|portion))|\b(?:accepted (?:amount|commitment|subscription)|amount (?:so )?accepted)\b[^.;]{0,120}\b(?:notif\w+|notice|confirm\w*|letter|statement|register|schedule)/i;

const signatureParagraphs = (doc: DocModel): Paragraph[] =>
  readingSections(doc)
    .filter((s) => s.id.startsWith("signature"))
    .flatMap((s) => doc.paragraphs.slice(s.from, s.to));

// "the Questionnaire, the AML Supplement and the CRS Form" -> its names, without the small words.
const names = (list: string) =>
  list
    .split(/,\s*(?:and\s+)?|\s+and\s+(?=(?:the|this|any)\s)/)
    .map((x) => x.replace(/^(?:and|the|this|any|each of)\s+/gi, "").trim())
    .filter((x) => /^[A-Z]/.test(x));
const key = (s: string) =>
  new Set((s.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !/^(?:the|and|form|prospective|this)$/.test(w)));
const covers = (list: string, name: string) => {
  const have = key(list);
  const want = [...key(name)];
  return want.length === 0 || want.filter((w) => have.has(w)).length / want.length >= 0.6;
};

export const signatureBlocks: CheckDef = {
  id: "S-SIGN",
  pack: "subscription",
  name: "Somebody has no place to sign",
  description:
    "Looks at the signature pages: joint investors with one signature line, a fund that accepts or rejects subscriptions and has no place to accept, a fund that can accept part of the amount and has no place to write how much, and a page that names the documents it signs and leaves one out.",
  categories: ["missing-component"],
  run: ({ doc }) => {
    const page = signatureParagraphs(doc);
    if (page.length === 0) return []; // reported by S-PACKAGE
    const onPage = page.map((p) => p.text).join("\n");
    const ids = new Set(page.map((p) => p.idx));
    const body = doc.paragraphs.filter((p) => !ids.has(p.idx));
    const issues: (Issue | null)[] = [];
    const add = (
      i: Pick<Issue, "severity" | "title" | "description" | "suggestion"> & {
        counselQuestion: string;
        evidence: { paraIdx: number; quote: string }[];
      },
    ) =>
      issues.push(
        makeIssue(doc, { ruleId: "S-SIGN", category: "missing-component", basis: "B", resolution: "counsel", confidence: 0.8, ...i }),
      );
    const at = (p: Paragraph) => sectionLabel(doc, p.sectionId);

    // 1. Joint investors, one line.
    const joint = body
      .flatMap((p) =>
        sentences(p.text)
          .filter((s) => JOINT.test(s))
          .map((quote) => ({ p, quote })),
      )
      .sort((a, b) => Number(/\bsign/i.test(b.quote)) - Number(/\bsign/i.test(a.quote)))[0];
    const lines = page.flatMap((p) => Array.from(p.text.matchAll(INVESTOR_LINE), (m) => ({ paraIdx: p.idx, quote: m[0].slice(0, 60) })));
    if (joint && lines.length === 1 && !SECOND_LINE.test(onPage))
      add({
        severity: "S1",
        title: "Joint investors can subscribe, and there is one signature line",
        description: `${at(joint.p)} lets investors subscribe together, but the signature page has a single line. The second investor would not be bound, and the form could not collect their signature.`,
        evidence: [{ paraIdx: joint.p.idx, quote: joint.quote }, lines[0]],
        suggestion: "Ask the fund for a signature block for each joint investor.",
        counselQuestion: "Joint investors may subscribe. Where does the second investor sign?",
      });

    // 2. The fund decides whether to accept, and the page has nowhere to say so.
    const decides = body.flatMap((p) =>
      sentences(p.text)
        .filter((s) => MAY_REJECT.test(s))
        .map((quote) => ({ p, quote })),
    )[0];
    if (decides && !ACCEPTED.test(onPage) && !body.some((p) => BY_NOTICE.test(p.text)))
      add({
        severity: "S2",
        title: "The signature page has no place for the fund to accept",
        description: `${at(decides.p)} says the fund accepts or rejects each subscription, in whole or in part, but the signature page has no acceptance block and no place for the accepted amount.`,
        evidence: [
          {
            paraIdx: decides.p.idx,
            quote: decides.quote.length > 200 ? (decides.quote.match(MAY_REJECT) ?? [decides.quote])[0] : decides.quote,
          },
          { paraIdx: page[0].idx, quote: page[0].text.slice(0, 80) },
        ],
        suggestion: "Ask the fund how it records acceptance and the accepted amount.",
        counselQuestion: "How does the General Partner accept a subscription, and where is the accepted amount recorded?",
      });

    // 2b. The fund can take part of the amount, and the page has only the amount asked for.
    else {
      const part = body.flatMap((p) =>
        sentences(p.text)
          .filter((s) => /\b(?:accept|allot|allocat|issue|scal)/i.test(s) && IN_PART.test(s))
          .map((quote) => ({ p, quote: quote.match(IN_PART)![0] })),
      )[0];
      const asked = page.flatMap((p) => {
        const m = p.text.match(ASKED_AMOUNT);
        return m ? [{ paraIdx: p.idx, quote: m[0].trim() }] : [];
      })[0];
      if (part && asked && !page.some((p) => TAKEN_AMOUNT.test(p.text)) && !doc.paragraphs.some((p) => AMOUNT_BY_NOTICE.test(p.text)))
        add({
          severity: "S2",
          title: "Nowhere to write the amount the fund accepts",
          description: `${at(part.p)} lets the fund accept a subscription ${part.quote}, but the signature page has only the amount asked for ("${asked.quote}"). If the fund takes less, the file has no place to record it.`,
          evidence: [{ paraIdx: part.p.idx, quote: part.quote }, asked],
          suggestion: "Ask the fund where the accepted amount is recorded.",
          counselQuestion: "The fund may accept part of a subscription. Where is the accepted amount recorded?",
        });
    }

    // 3. The page says which documents it signs, and one that is part of the agreement is not among them.
    const signs = doc.paragraphs.flatMap((p) => {
      const m = p.text.match(/signature page[^.;]{0,30}\bconstitutes (?:the )?execution(?: and delivery)? of ([^.;]+)/i);
      return m ? [{ p, quote: m[0], list: m[1] }] : [];
    })[0];
    const part = body.flatMap((p) => {
      const m = p.text.match(/([^.;:(]{10,400}?)\s*,?\s*(?:each\s+)?attached hereto and (?:forming|made|which form|form)\s+a?\s*part/i);
      return m ? [{ p, list: m[1] }] : [];
    })[0];
    const left = signs && part ? names(part.list).filter((x) => x.split(/\s+/).length > 1 && !covers(signs.list, x)) : [];
    if (signs && part && left.length > 0)
      add({
        severity: "S2",
        title: `The signature page does not cover ${left.join(" and ")}`,
        description: `${at(part.p)} makes it part of the agreement, but the signature page lists the documents it signs and leaves it out. It would stay unsigned.`,
        evidence: [
          { paraIdx: signs.p.idx, quote: signs.quote },
          { paraIdx: part.p.idx, quote: left[0] },
        ],
        suggestion: "Ask the fund to name it on the signature page, or to confirm that it is signed separately.",
        counselQuestion: `Is ${left.join(" and ")} signed with the signature page or separately?`,
      });
    return compact(issues);
  },
};
