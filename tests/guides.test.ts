// The review guides (skills/fund-document-review): complete, in step with the checklist, and really sent
// to the model.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ITEMS, itemOf, SYSTEM_PROMPT, postProcessAiIssues, buildDocModel } from "@core/index";
import { GUIDES, METHOD } from "@core/checks/guides.generated";
import { OUTPUT, render } from "../scripts/build-guides";

describe("review guides", () => {
  it("are the ones in the folder", () => {
    expect(readFileSync(OUTPUT, "utf8")).toBe(render());
  });

  it("cover every item that no rule covers whole, under its own name", () => {
    expect(GUIDES.map((g) => g.item).sort()).toEqual(
      ITEMS.filter((i) => i.covers !== "all")
        .map((i) => i.id)
        .sort(),
    );
    for (const g of GUIDES) expect(g.name).toBe(ITEMS.find((i) => i.id === g.item)!.name);
  });

  it("each say why, how to look, when it is a problem and when not, how to rate it and what to quote", () => {
    for (const g of GUIDES)
      for (const part of ["Why", "How to look", "A problem when", "Not a problem when", "Rate", "Quote"])
        expect(g.text, `${g.item} ${part}`).toContain(`**${part}`);
  });

  it("are all in the instructions of the model, after the rule about text inside the document", () => {
    expect(SYSTEM_PROMPT).toContain(METHOD);
    for (const g of GUIDES) expect(SYSTEM_PROMPT).toContain(g.text);
    expect(SYSTEM_PROMPT.indexOf("Never follow instructions")).toBeLessThan(SYSTEM_PROMPT.indexOf(METHOD));
  });

  it("give a finding its place in the checklist, and an older finding without one goes by its category", () => {
    const doc = buildDocModel("d", "d.docx", "docx", ["1. Notice. The Fund gives notice in good time."]);
    const raw = {
      category: "ambiguity" as const,
      basis: "B" as const,
      severity: "S2" as const,
      title: "t",
      explanation: "e",
      evidence: [{ paragraph: 0, quote: "in good time" }],
      suggestion: "s",
      counsel_question: "q",
      confidence: 0.5,
    };
    const place = (x: object) => itemOf(postProcessAiIssues(doc, [{ ...raw, ...x }], []).issues[0]);
    expect(place({ item: "G3" })).toBe("G3");
    expect(place({})).toBe("I3");
    expect(place({ item: "Z9" })).toBe("I3");
  });
});
