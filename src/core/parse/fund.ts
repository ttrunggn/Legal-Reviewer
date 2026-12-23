// Which fund a document belongs to, read from its text ("Kestrel Bay Infrastructure Fund I, L.P. ... (the "Fund")").
// File names are not used: they change between rounds and say nothing reliable about the fund.
import type { DocModel, Paragraph } from "../types";

// Capitalised words followed by a legal form. A comma is allowed only just before the legal form,
// so "Alpha GP LLC, Beta Fund, L.P." gives two names, not one.
const ENTITY_RE =
  /(?:[A-Z0-9][\w&'’.-]*\s+(?:(?:of|&)\s+)?){1,10}?(?:[A-Z0-9][\w&'’-]*\s*)?,?\s*(?:L\.\s?P\.|LP|L\.L\.C\.|LLC|LLP|Ltd\.?|Limited|LIMITED|Inc\.?|SCSp|S\.C\.Sp\.|SICAV|PLC|plc|Unit Trust|UNIT TRUST)(?![\w])/g;

// What a document calls the fund, most specific first.
const ROLES = ["Fund", "Partnership", "Company", "Issuer", "Trust"];
const roleRe = (role: string) => new RegExp(`\\([^()]{0,80}["“]${role}["”][^()]{0,60}\\)`);
// "acting by its general partner X GP Ltd." names the manager, not the fund.
const OTHER_PARTY_RE = /(?:general partner|manager|adviser|advisor|administrator)[,:]?\s*(?:is\s+)?$/i;

// The name stands close to what is being read, so only that stretch is searched (this also keeps
// very long paragraphs fast).
const REACH = 600;

function entityNames(text: string): string[] {
  return Array.from(text.matchAll(ENTITY_RE))
    .filter((m) => !OTHER_PARTY_RE.test(text.slice(0, m.index)))
    .map((m) => m[0].trim());
}

const fold = (name: string) =>
  name
    .toLowerCase()
    .replace(/[.,'’]/g, "")
    .replace(/[^a-z0-9&]+/g, " ")
    .replace(/\bl p\b/g, "lp")
    .replace(/\blimited$/, "ltd")
    .replace(/^the /, "")
    .trim();

function find(paragraphs: Paragraph[]): string | null {
  // 1. The name right before the defined term: 'Kestrel Bay ..., L.P., a Cayman Islands ... (the "Fund")'.
  for (const role of ROLES) {
    for (const p of paragraphs) {
      const m = roleRe(role).exec(p.text);
      if (!m) continue;
      const before = p.text.slice(0, m.index);
      const lastTerm = Math.max(before.lastIndexOf('")'), before.lastIndexOf("”)"));
      const names = entityNames(before.slice(lastTerm + 1).slice(-REACH));
      if (names.length) return names[names.length - 1];
    }
  }
  // 2. '"Fund" means Kestrel Bay ..., L.P.'
  for (const role of ROLES) {
    for (const p of paragraphs) {
      const m = new RegExp(`["“]${role}["”]\\s+(?:means|refers to|is)\\s+`).exec(p.text);
      const name = m && entityNames(p.text.slice(m.index + m[0].length, m.index + REACH))[0];
      if (name) return name;
    }
  }
  // 3. The title at the top of the document.
  for (const p of paragraphs.slice(0, 8)) {
    const name = entityNames(p.text.slice(0, REACH))[0];
    if (name) return name;
  }
  return null;
}

// The fund's name as written, without its legal form ("Kestrel Bay Infrastructure Fund I"), or null.
export function fundNameOf(doc: Pick<DocModel, "paragraphs">): string | null {
  const name = find(doc.paragraphs);
  return name ? name.replace(/,?\s*(?:L\.\s?P\.|LP|L\.L\.C\.|LLC|LLP|Ltd\.?|Limited|LIMITED|Inc\.?|SCSp|S\.C\.Sp\.|PLC|plc)$/, "") : null;
}

// A comparable form of the fund's name ("kestrel bay infrastructure fund i lp"), or null when the
// document does not say. "Fund I" and "Fund II" are different funds.
export function fundKeyOf(doc: Pick<DocModel, "paragraphs">): string | null {
  const name = find(doc.paragraphs);
  return name ? fold(name) : null;
}
