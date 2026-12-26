// Two places in the menu, none on the fund's page, and no dead ends for the pages that left the app.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Nav } from "../app/components/nav";
import config from "../next.config";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
const menu = (at: string) => {
  path = at;
  return Array.from(renderToStaticMarkup(createElement(Nav)).matchAll(/<a([^>]*)>([^<]+)<\/a>/g), (m) => [m[2], m[1].includes("active")]);
};

it("the menu holds the contracts and adding one", () => {
  expect(menu("/")).toEqual([["Contracts", true], ["Add a contract", false]]); // prettier-ignore
  expect(menu("/reviews/1")).toEqual(menu("/"));
  expect(menu("/new")).toEqual([["Contracts", false], ["Add a contract", true]]); // prettier-ignore
  expect(menu("/fund/abc")).toEqual([]);
});
it("the addresses of removed pages lead to the contracts", async () => {
  const to = Object.fromEntries((await config.redirects!()).map((r) => [r.source, r.destination]));
  for (const page of ["performance", "prototype", "evaluation", "learning", "checks", "governance"]) expect(to[`/${page}`]).toBe("/");
});
