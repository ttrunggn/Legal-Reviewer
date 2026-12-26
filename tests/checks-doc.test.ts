import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { checksDoc } from "../scripts/checks-doc";

it("docs/CHECKS.md matches the code (npm run checks-doc writes it)", () => {
  expect(readFileSync("docs/CHECKS.md", "utf8")).toBe(checksDoc());
});
