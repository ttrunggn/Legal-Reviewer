// Key terms are shown to the fund exactly as the clause states them.
import { describe, expect, it } from "vitest";
import { analyzeSample } from "./helpers";

describe("notice period", () => {
  it("keeps the words of the number and leaves out the words before it", async () => {
    for (const name of ["kestrel-bay-subscription-booklet.docx", "kestrel-bay-subscription-booklet.pdf"]) {
      const titles = (await analyzeSample(name)).issues.map((i) => i.title);
      expect(titles).toContain("Drawdown notice period differs: fifteen (15) Business Days vs 10 Business Days");
    }
  });
});
