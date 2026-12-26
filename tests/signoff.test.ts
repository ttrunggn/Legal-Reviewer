// Reading and signing: the 26 items, the sections, the gate, and what a signature is worth on the next version.
import { describe, expect, it } from "vitest";
import { buildDocModel } from "@core/parse/structure";
import { runRuleChecks } from "@core/checks/engine";
import { newReview } from "@core/review/migrate";
import { applyAction, readiness, type ReviewAction } from "@core/review/workflow";
import { ITEMS, itemOf } from "@core/signoff/items";
import { readingSections } from "@core/signoff/sections";
import { gate, viewItems, viewSections } from "@core/signoff/state";
import { carryOver, carryText, rereadWords } from "@core/signoff/carry";
import { PACKS } from "@core/checks/registry";
import type { AnalysisResult, Review } from "@core/types";
import { buildDemoRound1 } from "@server/demo";
import { analyzeSample, readAll } from "./helpers";

const V1 = "kestrel-bay-subscription-booklet.docx";
const V2 = "kestrel-bay-subscription-booklet-v2.docx";
const act = (r: Review, a: ReviewAction, who = "Ann") => applyAction(r, who, a).review;
const section = (r: Review, id: string) => viewSections(r).find((s) => s.id === id)!;
const item = (r: Review, id: string) => viewItems(r).find((i) => i.item.id === id)!;

// A small package with nothing wrong in it for the rules, so the gate depends on people alone.
const CLEAN = [
  "SUBSCRIPTION AGREEMENT",
  'This subscription agreement (this "Agreement") is made between Alder Fund, L.P. (the "Fund") and the investor named below (the "Investor").',
  "1. SUBSCRIPTION",
  "1.1 The Investor subscribes for the amount stated on the signature page of this Agreement and shall pay the Fund within ten (10) days.",
  "2. PROMISES",
  "2.1 The Investor is an accredited investor and has completed the questionnaire in Annex A of this Agreement.",
  "2.2 The Investor gives the Fund Form W-9 if the Investor is a U.S. person and Form W-8 otherwise, for anti-money laundering checks too.",
  "3. LAW",
  "3.1 This Agreement is governed by the laws of the State of Delaware.",
  "SIGNATURE PAGE",
  "Signature: ____________",
  "ANNEX A. INVESTOR QUESTIONNAIRE",
  "What is the legal name of the Investor? ____________",
];
const analyse = (paragraphs: string[]): AnalysisResult => {
  const doc = buildDocModel("d", "alder.docx", "docx", paragraphs);
  const { issues, packs } = runRuleChecks(doc);
  return { doc, issues, checkPacks: packs, ai: { status: "not-run" }, paths: [] };
};
const small = (change: (p: string[]) => string[] = (p) => p, name = "alder.docx") =>
  newReview(analyse(change([...CLEAN])), name, "Tester", "test");
const edit = (from: string, to: string) => (p: string[]) => p.map((x) => x.replace(from, to));

describe("the 26 items", async () => {
  const fresh = newReview(await analyzeSample(V2), V2, "Tester", "test");

  it("cover every rule, and every finding belongs to one", () => {
    expect(ITEMS).toHaveLength(26);
    const rules = PACKS.flatMap((p) => p.checks.map((c) => c.id));
    expect(rules.filter((r) => !ITEMS.some((i) => i.rules.includes(r)))).toEqual([]);
    expect(ITEMS.flatMap((i) => i.rules).filter((r) => !rules.includes(r))).toEqual([]);
    for (const i of fresh.result.issues) expect(ITEMS.some((x) => x.id === itemOf(i))).toBe(true);
  });
  it("never call an item checked when the app looked at part of it, or not at all", () => {
    for (const v of viewItems(fresh)) {
      if (v.item.covers !== "all") {
        expect(["not-checked", "findings"], v.item.id).toContain(v.state);
        expect(v.reason, v.item.id).not.toBe("");
      } else expect(["clear", "findings"], v.item.id).toContain(v.state);
    }
  });
  it("an AI reading that found nothing does not make an item checked", () => {
    const read: Review = { ...fresh, result: { ...fresh.result, ai: { status: "ok", source: "model", model: "m", kept: 0 } } };
    expect(item(read, "E1")).toMatchObject({ state: "not-checked" });
    expect(item(read, "E1").reason).toMatch(/one reading can miss/);
  });
  it("says so when a rule could not run on this document", () => {
    const doc = { ...fresh.result.doc, warnings: ["Check failed and was skipped: R-XREF: boom"] };
    expect(item({ ...fresh, result: { ...fresh.result, doc } }, "C1")).toMatchObject({
      state: "not-checked",
      reason: expect.stringMatching(/error/),
    });
    const letter = { ...fresh, result: { ...fresh.result, checkPacks: ["core"], issues: [] } };
    expect(item(letter, "G1").reason).toMatch(/subscription documents only/);
  });
  it("are checked by a named person, one by one, and that can be taken back", () => {
    expect(() => act(fresh, { type: "check-item", itemId: "B1" })).toThrow(/whole of this item/);
    expect(() => act(fresh, { type: "check-item", itemId: "I2" })).toThrow(/section by section/);
    let r = act(fresh, { type: "check-item", itemId: "D3" });
    expect(item(r, "D3")).toMatchObject({ state: "by-person", by: ["Ann"], reason: "" });
    expect(r.audit.at(-1)).toMatchObject({ actor: "Ann", action: "item-checked" });
    r = act(r, { type: "uncheck-item", itemId: "D3" });
    expect(item(r, "D3").state).toBe("not-checked");
  });
});

describe("sections", async () => {
  it("hold every paragraph exactly once", async () => {
    for (const name of [V1, V2, "lanternfield-subscription-agreement.docx", "lanternfield-subscription-agreement.pdf"]) {
      const { doc } = await analyzeSample(name);
      const s = readingSections(doc);
      expect(s[0].from).toBe(0);
      expect(s.at(-1)!.to).toBe(doc.paragraphs.length);
      for (let i = 1; i < s.length; i++) expect(s[i].from).toBe(s[i - 1].to);
      expect(new Set(s.map((x) => x.id)).size).toBe(s.length);
    }
  });
  it("keep the signature pages and a form after them apart from the last clause", () => {
    const doc = buildDocModel("d", "d.docx", "docx", [
      "1.1 The Investor subscribes.",
      "SIGNATURE PAGE",
      "By: ______",
      "INVESTOR PROFILE FORM",
      "Name: ______",
      "ANNEX A. TAX",
      "Text.",
    ]);
    expect(readingSections(doc).map((s) => s.label)).toEqual(["Section 1", "Signature pages", "Investor profile form", "Annex A"]);
  });
  it("read a text with no headings as one section", () => {
    expect(readingSections(buildDocModel("d", "d.txt", "txt", ["Some text.", "More text."])).map((s) => s.label)).toEqual(["Whole text"]);
  });
});

describe("the gate", () => {
  const signedAll = () => readAll(small(), true, "Ann");

  it("stays closed on a clean document until people have signed", () => {
    const r = small();
    expect(r.result.issues.filter((i) => i.severity !== "S3")).toEqual([]);
    expect(gate(r).open).toBe(false);
    expect(readiness(r)).toBe("to-sign");
    expect(readiness(readAll(r))).toBe("to-sign"); // the sections alone are not enough while the package signature is asked for
    expect(readiness(signedAll())).toBe("ready");
  });
  it("opens on the section signatures alone when the package signature is taken out", () => {
    const r = readAll(small());
    expect(gate(r).reasons.map((x) => x.kind)).toEqual(["items", "package"]);
    expect(gate(r, [], { packageSignature: false }).open).toBe(true);
    expect(gate(small(), [], { packageSignature: false }).open).toBe(false);
  });
  it("needs every section: one missing signature closes it", () => {
    const r = signedAll();
    const back = act(r, { type: "withdraw-signature", sectionId: "2", note: "Wrong file." });
    expect(readiness(back)).toBe("to-sign");
    expect(back.signOff.package).toBeUndefined(); // it stood on all the sections
    expect(() => act(r, { type: "withdraw-signature", sectionId: "2", note: "" })).toThrow(/why/);
  });
  it("does not let anybody sign over a blocking finding, or sign without a name", () => {
    const r = small(edit("ten (10) days", "ten (15) days"));
    expect(section(r, "1").blocking).toHaveLength(1);
    expect(() => act(r, { type: "sign-section", sectionId: "1", as: "signed" })).toThrow(/problem to settle first/);
    expect(() => applyAction(r, " ", { type: "sign-section", sectionId: "2", as: "signed" })).toThrow(/name/);
    const read = act(r, { type: "sign-section", sectionId: "1", as: "read" });
    expect(section(read, "1").state).toBe("read");
    expect(gate(read).reasons.map((x) => x.kind)).toContain("sections"); // read is not signed
    expect(() => act(readAll(read), { type: "sign-package" })).toThrow(/Not yet/);
  });
  it("settles a condition only with a written one, and never for a blocking finding", () => {
    const r = small(edit("within ten (10) days", "within a reasonable time"));
    const vague = r.result.issues.find((i) => i.ruleId === "R-VAGUE")!;
    expect(gate(readAll(r)).reasons.map((x) => x.kind)).toContain("conditions");
    expect(() => act(r, { type: "accept", issueId: vague.id, note: " " })).toThrow(/condition/);
    const ok = readAll(act(r, { type: "accept", issueId: vague.id, note: "The form asks for the date." }), true);
    expect(readiness(ok)).toBe("conditional");
    const s1 = small(edit("ten (10) days", "ten (15) days"));
    expect(() => act(s1, { type: "accept", issueId: s1.result.issues.find((i) => i.severity === "S1")!.id, note: "x" })).toThrow(
      /cannot go ahead/,
    );
  });
  it("closes again when a finding is reopened, and drops the signatures that stood on it", () => {
    let r = small(edit("ten (10) days", "ten (15) days"));
    const id = r.result.issues.find((i) => i.severity === "S1")!.id;
    r = readAll(act(r, { type: "dismiss", issueId: id, note: "Counsel confirmed." }), true);
    expect(readiness(r)).toBe("ready");
    const again = act(r, { type: "reopen", issueId: id });
    expect(readiness(again)).toBe("blocked");
    expect(section(again, "1").signature).toBeUndefined();
    expect(section(again, "2").state).toBe("signed");
    expect(again.audit.filter((e) => e.action === "signature-dropped")).toHaveLength(2);
  });
  it("opens a signed section again when a finding comes up later, as from an AI reading", () => {
    const r = signedAll();
    const late = { ...small(edit("ten (10)", "ten (15)")).result.issues.find((i) => i.severity === "S1")!, id: "AI-late" };
    const after: Review = { ...r, result: { ...r.result, issues: [...r.result.issues, late] } };
    expect(section(after, "1")).toMatchObject({ state: "reopened", left: true });
    expect(section(after, "2").state).toBe("signed");
    expect(readiness(after)).toBe("blocked");
  });
  it("records who signed, which words, and what was open", () => {
    const r = act(small(), { type: "sign-section", sectionId: "2", as: "signed" });
    const s = r.signOff.sections["2"];
    expect(s).toMatchObject({ by: "Ann", kind: "signed", asked: "all", notChecked: ["F3", "I2", "I3", "J1"] });
    expect(s.textKey).not.toBe(small(edit("accredited investor", "qualified client")).signOff.sections["2"]?.textKey);
    expect(r.audit.at(-1)!.detail).toMatch(/I read this section in this version/);
    expect(() => act(r, { type: "sign-section", sectionId: "2", as: "signed" })).toThrow(/already signed/);
  });
});

describe("a signature on the next version", () => {
  const v1 = readAll(small(), true, "Ann");
  const next = (change: (p: string[]) => string[]) => {
    const r = small(change, "alder-v2.docx");
    r.signOff = carryOver(v1, r);
    return r;
  };
  const states = (r: Review) => Object.fromEntries(viewSections(r).map((s) => [s.id, s.state]));

  it("stays when nothing changed, and the package has to be signed again", () => {
    const r = next((p) => p);
    expect(Object.values(states(r)).every((s) => s === "kept")).toBe(true);
    expect(section(r, "2").signature).toMatchObject({ by: "Ann", keptFrom: { fileName: "alder.docx" } });
    expect(r.signOff.package).toBeUndefined();
    expect(r.signOff.items).toEqual({});
    expect(readiness(r)).toBe("to-sign");
  });
  it("goes for the section whose text changed, and shows only the new sentence", () => {
    const r = next(edit("laws of the State of Delaware.", "laws of the State of Delaware. The courts of Delaware decide."));
    expect(states(r)).toMatchObject({ "1": "kept", "2": "kept", "3": "changed" });
    expect(section(r, "3").reread!.marks.map((m) => m.words)).toEqual(["The courts of Delaware decide."]);
  });
  it("goes for a section that refers to something that changed", () => {
    const r = next(edit("What is the legal name of the Investor?", "What is the full legal name of the Investor and its owner?"));
    expect(states(r)).toMatchObject({ "Annex A": "changed", "2": "changed", "1": "kept" });
    const [mark] = section(r, "2").reread!.marks;
    expect(mark).toMatchObject({ changed: false, why: "Annex A changed" });
    expect(mark.words).toContain("Annex A");
  });
  it("does not put a new person's name to words only the first one read", () => {
    const r = next(edit("What is the legal name of the Investor?", "What is the full legal name of the Investor and its owner?"));
    const id = viewSections(r).find((s) => s.label === "Section 2")!.id;
    const signed = applyAction(r, "Ben", { type: "sign-section", sectionId: id, as: "signed" }).review.signOff.sections[id];
    expect(signed).toMatchObject({ by: "Ben", asked: "changes" });
    expect(signed.statement).toMatch(/every passage marked to read again.*has not changed since Ann put their name to it/);
  });
  it("goes for a section that uses a term whose definition changed", () => {
    const r = next(edit('the investor named below (the "Investor")', 'the investor and its affiliates (the "Investor")'));
    expect(section(r, "2").reread!.reasons.join(" ")).toMatch(/defined differently: .*Investor/);
    expect(states(r)["3"]).toBe("kept"); // it does not use the term
  });
  it("opens a section in full when new text elsewhere can override it", () => {
    const r = next((p) =>
      p.flatMap((x) => (x.startsWith("3.1") ? [x, "3.2 Notwithstanding anything in this Agreement, the Fund may change any date."] : [x])),
    );
    expect(section(r, "1").reread).toMatchObject({ all: true });
    expect(section(r, "1").reread!.reasons.join(" ")).toMatch(/override/);
  });
  it("goes for every section when the file format changed", () => {
    const r = small((p) => p, "alder-v2.pdf");
    r.result.doc.format = "pdf";
    r.signOff = carryOver(v1, r);
    expect(viewSections(r).every((s) => s.state === "changed" && s.reread!.all)).toBe(true);
  });
  it("is not invented for a section nobody read before", () => {
    const some = act(small(), { type: "sign-section", sectionId: "1", as: "signed" });
    const r = small((p) => p, "alder-v2.docx");
    r.signOff = carryOver(some, r);
    expect(states(r)).toMatchObject({ "1": "kept", "2": "to-read", "3": "to-read" });
  });
  it("matches the Kestrel Bay example: 1 of 12 sections stays, and less than two thirds has to be read again", async () => {
    const one = await buildDemoRound1("Tester");
    const two = newReview(await analyzeSample(V2), V2, "Tester", "test");
    two.signOff = carryOver(one, two);
    const s = viewSections(two);
    expect(s.filter((x) => x.state === "kept").map((x) => x.label)).toEqual(["Exhibit B"]);
    expect(s.filter((x) => x.state === "changed")).toHaveLength(11);
    const toRead = s.reduce((n, x) => n + (x.reread ? rereadWords(two.result.doc, x, x.reread) : 0), 0);
    expect(toRead).toBeLessThan(520);
    expect(section(two, "5").reread!.removed.join()).toMatch(/^5\.3/);
    expect(carryText(one, two)).toMatch(/kept, because nothing they depend on changed: Exhibit B\./);
  });
});
