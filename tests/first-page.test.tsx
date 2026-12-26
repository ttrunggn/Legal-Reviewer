// The first page and the guided example: what a newcomer reads comes from the app's own checks.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildExample } from "@server/example";
import { Home } from "../app/home";
import { Walk } from "../app/example/walk";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => {} }) }));

describe("first page", () => {
  it("shows a real mistake of the sample, in the contract's own words", async () => {
    const e = await buildExample();
    expect(e.places.map((p) => [p.where, p.value])).toEqual([
      ["Section 2.2", "$1,000,000"],
      ["Annex A, Part B", "$500,000"],
    ]);
    expect(e.corrected.map((c) => [c.value, ...c.places.map((p) => p.value)])).toEqual([
      ["$1,000,000", "$1,000,000", "$1,000,000"],
      ["$500,000", "$500,000", "$500,000"],
    ]);
    const html = renderToStaticMarkup(createElement(Home, { example: e }));
    expect(html).toContain("Only the fund can say which one is right.");
    expect(html).toMatch(/href="\/example"[^>]*>See an example, step by step</);
    expect(html).not.toMatch(/prototype|finding|<details[^>]* open/i);
  });
  it("starts the example on its first step and says the contract is invented", async () => {
    const html = renderToStaticMarkup(createElement(Walk, { example: await buildExample() }));
    expect(html).toContain("Example with an invented contract: Lanternfield Growth Partners II");
    expect(html).toContain("Step 1 of 6");
  });
});
