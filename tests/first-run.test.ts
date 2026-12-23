// The Detection quality page opens with the first blind run. These figures must stay those of the
// recorded output, whatever happens to the checks later.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIRST_RUN } from "../src/core/eval/first-run";

describe("first blind run", () => {
  const log = readFileSync("docs/holdout-first-run.txt", "utf8");
  const docx = log.split(/^== /m).find((s) => s.startsWith("kestrel-bay-subscription-booklet (holdout, docx)"))!;

  it("matches the recorded output", () => {
    expect(docx).toContain(`Completeness (recall): ${FIRST_RUN.found}/${FIRST_RUN.total}`);
    expect(docx).toContain(`Correctness (precision): ${FIRST_RUN.real}/${FIRST_RUN.reported}`);
  });

  it("lists every miss", () => {
    expect(docx.match(/^ +MISSED /gm)).toHaveLength(FIRST_RUN.missed.length);
    expect(FIRST_RUN.missed).toHaveLength(FIRST_RUN.total - FIRST_RUN.found);
    expect(docx.match(/^ +EXTRA /gm)).toHaveLength(FIRST_RUN.reported - FIRST_RUN.real);
  });
});
