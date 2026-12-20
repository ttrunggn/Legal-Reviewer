// Clicks through the review screens in a simulated browser (jsdom) against a running server.
// Start the app first (npm run build && npm start -- -p 3123), then: npx tsx scripts/test-ui.tsx
// It checks that each screen renders, that buttons do what they say, and that the page shows
// the server's answer (including refusals) after each click. It does not check visual layout.
//
// Timing: instead of fixed pauses, every step waits until the page's requests to the server have
// all come back (and, for a new page, until its own text is on screen), up to UI_TIMEOUT_MS
// (default 60 s). A server that is slow the first time (cold start, or `next dev` compiling a page
// on first visit) then makes the test slower, not wrong.
import { JSDOM } from "jsdom";

const BASE = process.env.UI_BASE ?? "http://localhost:3123";
const dom = new JSDOM("<!doctype html><html><body><div id=root></div></body></html>", { url: BASE + "/", pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
for (const k of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Element",
  "Node",
  "Event",
  "MouseEvent",
  "KeyboardEvent",
  "InputEvent",
  "localStorage",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLSelectElement",
])
  Object.defineProperty(g, k, { value: (dom.window as unknown as Record<string, unknown>)[k], configurable: true, writable: true });
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = dom.window; // next/link reads `self`
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
const TIMEOUT_MS = Number(process.env.UI_TIMEOUT_MS ?? 60_000);
const realFetch = globalThis.fetch;
let inFlight = 0; // requests the page (or this script) has sent and not yet received
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  inFlight++;
  try {
    return await realFetch(typeof input === "string" && input.startsWith("/") ? BASE + input : input, init);
  } finally {
    inFlight--;
  }
}) as typeof fetch;

let failures = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok - ${msg}`);
  else {
    failures++;
    console.error(`FAIL - ${msg}`);
  }
}
const text = () => document.body.textContent ?? "";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { act } = React;
  const tick = (ms: number) =>
    act(async () => {
      await sleep(ms);
    });
  // Waits until no request is pending (checked twice in a row, so a request started by the
  // previous answer is caught too), then lets React render the result.
  const settle = async (what = "the page") => {
    const start = Date.now();
    let quiet = 0;
    while (quiet < 2) {
      await tick(50);
      quiet = inFlight === 0 ? quiet + 1 : 0;
      if (Date.now() - start > TIMEOUT_MS) {
        check(false, `${what}: server still answering after ${TIMEOUT_MS / 1000} s`);
        return;
      }
    }
    await tick(50);
  };
  // Waits for something to appear on a page that has just been opened.
  const waitFor = async (cond: () => boolean, what: string) => {
    const start = Date.now();
    await settle(what);
    while (!cond() && Date.now() - start < TIMEOUT_MS) {
      await tick(200);
      await settle(what);
    }
    return cond();
  };
  const buttons = (label: string | RegExp) =>
    Array.from(document.querySelectorAll("button")).filter((b) =>
      typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? ""),
    );
  const click = async (el: Element | undefined, what: string) => {
    check(!!el, `found "${what}"`);
    if (!el) return;
    await act(async () => {
      (el as HTMLElement).dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
    await settle(`after "${what}"`);
  };
  const type = async (el: HTMLTextAreaElement | undefined, value: string) => {
    if (!el) return;
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(el, value);
      el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  };

  // A fresh review of the dev sample.
  localStorage.setItem("legal-reviewer-actor", "UI Test");
  const form = new FormData();
  form.set("actor", "UI Test");
  form.set("sample", "lanternfield-subscription-agreement");
  form.set("format", "docx");
  form.set("ai", "false");
  const created = await (await fetch("/api/reviews", { method: "POST", body: form })).json();
  check(created.id, "review created from sample");

  const { default: ReviewPage } = await import("../app/reviews/[id]/page");
  const root = createRoot(document.getElementById("root")!);
  await act(async () => {
    root.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: created.id }) }));
  });
  check(await waitFor(() => text().includes("lanternfield-subscription-agreement.docx"), "review page"), "review page shows the file name");
  check(text().includes("Blocked"), "review starts blocked (open S1 findings)");
  const openBefore = document.querySelectorAll(".issue").length;
  check(openBefore > 10, `findings list renders (${openBefore} open)`);

  // Put one finding on the checklist.
  await click(buttons("Add to checklist")[0], "Add to checklist");
  await click(buttons(/^Checklist for the fund/)[0], "Checklist tab");
  check(text().includes("Checklist C-1") && text().includes("Draft (not approved)"), "the finding starts draft checklist C-1");
  check(buttons(/Download email|Printable/).length === 0, "a draft cannot be exported before approval");
  await click(buttons(/^Findings/)[0], "Findings tab");
  check(document.querySelectorAll(".issue").length === openBefore - 1, "the finding leaves the open list");

  // Dismiss needs a reason; an empty reason is refused and the refusal is shown.
  await click(buttons("Not an issue…")[0], "Not an issue…");
  await click(buttons("Dismiss with this reason")[0], "Dismiss (empty reason)");
  check(text().includes("Say why this is not an issue"), "empty dismissal reason is refused with a message");
  await type(document.querySelector("textarea") as HTMLTextAreaElement, "Wording is intended.");
  await click(buttons("Dismiss with this reason")[0], "Dismiss with reason");
  check(document.querySelectorAll(".issue").length === openBefore - 2, "dismissed finding leaves the open list");

  // Everything else goes on the same draft checklist.
  await click(buttons("Select all shown")[0], "Select all shown");
  const addBtn = buttons(/Add selected to checklist \(\d+\)/)[0];
  check(addBtn?.textContent?.includes(`(${openBefore - 2})`), `all open findings selected: ${addBtn?.textContent}`);
  await click(addBtn, "Add selected to checklist");
  check(document.querySelectorAll(".group-title").length === 3, "checklist shows the three groups (add, clarify, correct)");
  check(text().includes("To add or complete") && text().includes("To clarify") && text().includes("To correct"), "group titles shown");
  check(!text().includes("Checklist C-2"), "added items join the existing draft instead of a new checklist");

  // Remove one item from the draft: it goes back to open.
  await click(buttons("Remove from checklist")[0], "Remove from checklist");
  await click(buttons("Approve for sending")[0], "Approve for sending");
  check(text().includes("Approved, ready to send"), "checklist approved");
  await click(buttons("Preview email")[0], "Preview email");
  const email = document.querySelector("pre.email")?.textContent ?? "";
  check(
    email.includes("Dear Fund team") && email.includes("TO ADD OR COMPLETE") && email.includes("[ ] 1."),
    "email preview is a checklist to the fund",
  );
  const html = await (
    await fetch(
      `/api/reviews/${created.id}/checklists/${(await (await fetch(`/api/reviews/${created.id}`)).json()).review.checklists[0].id}/export?format=html`,
    )
  ).text();
  check(html.includes("Print or save as PDF") && html.includes("To clarify"), "printable checklist page is served");
  await click(buttons("Mark as sent")[0], "Mark as sent");
  check(text().includes("Sent, waiting for the fund"), "checklist marked as sent");
  await click(buttons(/^Findings/)[0], "Findings tab");
  check(text().includes("Blocked"), "still blocked while the fund has not answered");
  await click(buttons(/^Checklist for the fund/)[0], "Checklist tab");

  // Record the fund's answers on every item.
  let n = 0;
  while (buttons("Resolved by fund").length > 0 && n < 40) {
    const areas = Array.from(document.querySelectorAll("textarea")) as HTMLTextAreaElement[];
    await type(areas[0], "Fund sent revised wording.");
    await click(buttons(n % 4 === 3 ? "No change needed" : "Resolved by fund")[0], `record answer ${++n}`);
  }
  check(text().includes("All items answered"), `all ${n} fund answers recorded`);

  // The removed item is still open, so it can go on a second checklist.
  await click(buttons(/^Findings/)[0], "Findings tab");
  check(document.querySelectorAll(".issue").length === 1, "the removed item is open again");
  await click(buttons("Add to checklist")[0], "Add the last item");
  await click(buttons(/^Checklist for the fund/)[0], "Checklist tab");
  check(text().includes("Checklist C-2"), "a second round starts checklist C-2");
  await click(buttons(/^Investor paths/)[0], "Investor paths tab");
  check(
    text().includes("simulated investors hit a problem") && document.querySelectorAll(".step.bad").length > 0,
    "investor paths tab shows paths with problems marked",
  );
  await click(buttons(/^Document/)[0], "Document tab");
  check(
    document.querySelectorAll(".doc p").length > 30 && document.querySelectorAll(".doc .hl").length > 5,
    "document tab shows paragraphs with cited ones highlighted",
  );
  await click(buttons(/^Audit trail/)[0], "Audit trail tab");
  check(
    text().includes("checklist-sent") && text().includes("fund-response") && text().includes("dismissed") && text().includes("UI Test"),
    "audit trail lists the decisions with the reviewer's name",
  );
  await act(async () => root.unmount());

  // Closed loop: load the demo round 1, then review round 2 and see the fund's earlier answers.
  const demo = await (
    await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "UI Test" }),
    })
  ).json();
  check(demo.id, "demo round 1 loaded");
  const again = await (
    await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "UI Test" }),
    })
  ).json();
  check(again.id === demo.id && again.replaced === true, "loading the demo again replaces round 1 instead of adding a copy");
  const learning = await (await fetch("/api/learning")).json();
  const demoAnswers = (learning.precedents as { reviewId: string }[]).filter((p) => p.reviewId === demo.id).length;
  check(demoAnswers === 18, `the demo's 18 fund answers are counted once (${demoAnswers})`);
  const f2 = new FormData();
  f2.set("actor", "UI Test");
  f2.set("sample", "kestrel-bay-subscription-booklet-v2");
  f2.set("format", "docx");
  f2.set("ai", "false");
  const r2 = await (await fetch("/api/reviews", { method: "POST", body: f2 })).json();
  const root2 = createRoot(document.getElementById("root")!);
  await act(async () => {
    root2.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r2.id }) }));
  });
  check(
    await waitFor(() => text().includes("look like items a fund has answered before"), "round 2 page"),
    "round 2 shows that some findings have earlier fund answers",
  );
  check(
    document.querySelectorAll(".precedent.recurring").length >= 1,
    "a problem the fund said was resolved but is still there is highlighted",
  );
  await click(buttons("Use this answer to dismiss…")[0], "Use this answer to dismiss");
  check(
    (document.querySelector("textarea") as HTMLTextAreaElement)?.value.includes("Fund answered in"),
    "the earlier answer is copied into the dismissal reason, for the reviewer to confirm",
  );
  await act(async () => root2.unmount());

  // Other screens.
  const pages: [string, string, string][] = [
    ["../app/checks/page", "Checks", "R-XREF"],
    ["../app/governance/page", "Governance", "What is the system allowed to do?"],
    ["../app/evaluation/page", "Detection quality", "kestrel-bay-subscription-booklet"],
    ["../app/learning/page", "Learning from funds", "How often funds confirmed each check"],
  ];
  for (const [mod, name, expect] of pages) {
    const { default: Page } = await import(mod);
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(React.createElement(Page));
    });
    check(await waitFor(() => text().includes(expect), `${name} page`), `${name} page renders (${expect})`);
    await act(async () => r.unmount());
  }

  // With AI_PROVIDER=file on the server: the AI layer runs without a key and every screen says the
  // findings come from a file, not a live model.
  const cfg = await (await fetch("/api/config")).json();
  if (cfg.aiSimulated) {
    const { ConfigNote } = await import("../app/components/config-note");
    const rn = createRoot(document.getElementById("root")!);
    await act(async () => {
      rn.render(React.createElement(ConfigNote));
    });
    check(
      await waitFor(() => text().includes("findings file, not a live model"), "config note"),
      "the AI source is shown as a findings file",
    );
    await act(async () => rn.unmount());
    const f3 = new FormData();
    f3.set("actor", "UI Test");
    f3.set("sample", "lanternfield-subscription-agreement");
    f3.set("format", "docx");
    f3.set("ai", "true");
    const r3 = await (await fetch("/api/reviews", { method: "POST", body: f3 })).json();
    const root3 = createRoot(document.getElementById("root")!);
    await act(async () => {
      root3.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r3.id }) }));
    });
    check(
      await waitFor(() => text().includes("AI layer (findings file, not a live model)"), "review with AI from file"),
      "the review page says its AI findings came from a file",
    );
    check(text().includes("AI layer (file, not a live model)"), "each AI finding is labelled as coming from the file");
    check(
      text().includes("Drawdown due date may be counted in calendar days") && text().includes("Needs human review"),
      "the planted finding with a quote not in the document is marked needs human review",
    );
    await act(async () => root3.unmount());
  } else console.log("(AI findings file not switched on: start the server with AI_PROVIDER=file to check its labels too)");

  if (failures) {
    console.error(`\n${failures} UI check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll UI checks passed.");
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
