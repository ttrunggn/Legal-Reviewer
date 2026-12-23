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
  const rows = () => document.querySelectorAll(".finding-row").length;
  const title = () => document.querySelector(".finding h2")?.textContent ?? "";
  check(await waitFor(() => text().includes("lanternfield-subscription-agreement.docx"), "review page"), "review page shows the file name");
  check(
    document.querySelector("h1")?.textContent === "Lanternfield Growth Partners II",
    "the page is titled with the fund's name, read from the document",
  );
  check(text().includes("Blocked by 9 findings"), "review starts blocked, and says by how many findings");
  check(document.querySelectorAll(".bar i").length === 9, "the progress bar has one cell for each blocking finding");
  const openBefore = rows();
  check(openBefore > 10, `findings list renders (${openBefore} open)`);
  check(
    document.querySelectorAll(".doc p").length > 30 && document.querySelectorAll(".doc mark").length > 5,
    "the document is beside the findings, with quoted passages marked",
  );
  const marked = () => Array.from(document.querySelectorAll(".doc mark.on")).map((m) => m.textContent ?? "");
  check(
    title().startsWith("Minimum commitment differs") && marked().length === 2,
    "the first finding is open and both its clauses are marked",
  );

  // Moving through the list: the next button, the J key, a click on a row, a click on a mark.
  await click(document.querySelector('[aria-label="Next finding"]') ?? undefined, "Next finding");
  const second = title();
  check(second !== "" && !second.startsWith("Minimum commitment"), `the next finding opens (${second})`);
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "k" }));
  });
  check(title().startsWith("Minimum commitment"), "the K key goes back one finding");
  await click(document.querySelectorAll(".finding-row button")[4], "fifth finding in the list");
  const fifth = document.querySelectorAll(".finding-row .t")[4]?.textContent;
  check(title() === fifth, "a click in the list opens that finding");
  await click(
    Array.from(document.querySelectorAll(".doc mark")).find((m) => m.textContent === "within a reasonable time"),
    "marked words in the document",
  );
  check(title().includes("within a reasonable time"), "a click on marked words opens their finding");
  await click(buttons(/^Defined terms/)[0], "Defined terms");
  check(document.querySelectorAll(".facts li").length === 23, "the defined terms found in the document are listed");
  await click(buttons("Key facts")[0], "Key facts");
  check(text().includes("Minimum commitment: $1,000,000"), "the key facts found in the document are listed");
  await click(buttons("Document")[0], "Document");

  // Filters.
  const choose = async (label: string, value: string) => {
    const el = document.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement | null;
    check(!!el, `found filter "${label}"`);
    await act(async () => {
      if (!el) return;
      el.value = value;
      el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
  };
  await click(buttons("Filter")[0], "Filter");
  await choose("Severity", "S1");
  check(rows() === 9, "the severity filter leaves the 9 blocking findings");
  await choose("Severity", "all");
  await choose("Basis", "C");
  check(rows() > 0 && rows() < openBefore, "the basis filter works");
  await choose("Basis", "all");
  await choose("Source", "ai");
  check(text().includes("Nothing matches these filters"), "the source filter works (the AI layer did not run here)");
  await choose("Source", "all");
  await click(buttons("Hide filters")[0], "Hide filters");
  await click(document.querySelectorAll(".finding-row button")[0], "first finding");

  // Put one finding on the checklist, take it back with Undo, and add it again.
  await click(buttons("Add to checklist")[0], "Add to checklist");
  check(rows() === openBefore - 1, "the finding leaves the open list");
  check(title() === second, "the next finding opens by itself after a decision");
  await click(buttons("Undo")[0], "Undo");
  check(rows() === openBefore && title().startsWith("Minimum commitment"), "Undo puts the finding back and opens it");
  await click(buttons("Add to checklist")[0], "Add to checklist again");
  await click(buttons(/^Checklist for the fund/)[0], "Checklist tab");
  check(text().includes("Checklist C-1") && text().includes("Draft (not approved)"), "the finding starts draft checklist C-1");
  check(dom.window.location.hash === "#checklist", "the open tab is kept in the address");
  check(
    buttons(/Preview email/).length === 0 && !text().includes("Download email draft") && !text().includes("Printable checklist"),
    "a draft cannot be exported before approval",
  );
  await click(buttons(/^Findings/)[0], "Findings tab");
  check(rows() === openBefore - 1, "the finding is not back in the open list");

  // Dismiss needs a reason; an empty reason is refused and the refusal is shown.
  await click(buttons("Not an issue…")[0], "Not an issue…");
  await click(buttons("Dismiss with this reason")[0], "Dismiss (empty reason)");
  check(text().includes("Say why this is not an issue"), "empty dismissal reason is refused with a message");
  await type(document.querySelector("textarea") as HTMLTextAreaElement, "Wording is intended.");
  await click(buttons("Dismiss with this reason")[0], "Dismiss with reason");
  check(rows() === openBefore - 2, "dismissed finding leaves the open list");
  check(!text().includes("Say why this is not an issue"), "the refusal message is gone");
  await click(buttons(/^Decided/)[0], "Decided");
  check(rows() === 2 && text().includes("On draft checklist"), "decided findings are listed with where they stand");
  await click(document.querySelectorAll(".finding-row button")[1], "the dismissed finding");
  check(text().includes("Wording is intended."), "a dismissed finding shows who dismissed it and why");
  check(buttons("Reopen").length === 1, "a dismissed finding can be reopened");
  await click(buttons(/^To decide/)[0], "To decide");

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
  check(text().includes("Download email draft (.eml)") && text().includes("Printable checklist"), "an approved checklist can be exported");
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
  check(document.querySelectorAll(".bar i.sent-to-fund").length > 0, "the progress bar shows what is with the fund");
  await click(buttons(/^Findings/)[0], "Findings tab");
  check(text().includes("Blocked by"), "still blocked while the fund has not answered");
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
  check(rows() === 1, "the removed item is open again");
  await click(buttons("Add to checklist")[0], "Add the last item");
  check(text().includes("Every finding is decided."), "the list says when nothing is left to decide");
  await click(buttons("Approve checklist C-2")[0], "the next step offered in the empty list");
  check(text().includes("Checklist C-2"), "a second round starts checklist C-2");
  await click(buttons(/^Investor paths/)[0], "Investor paths tab");
  check(
    text().includes("simulated investors hit a problem") && document.querySelectorAll(".step.bad").length > 0,
    "investor paths tab shows paths with problems marked",
  );
  await click(buttons(/^Audit trail/)[0], "Audit trail tab");
  check(
    text().includes("checklist-sent") && text().includes("fund-response") && text().includes("dismissed") && text().includes("UI Test"),
    "audit trail lists the decisions with the reviewer's name",
  );
  await act(async () => root.unmount());

  // The Overview groups documents by who has to act, each with one next step.
  const { default: Overview } = await import("../app/page");
  const rootO = createRoot(document.getElementById("root")!);
  await act(async () => {
    rootO.render(React.createElement(Overview));
  });
  check(
    await waitFor(() => text().includes("Lanternfield Growth Partners II"), "Overview page"),
    "Overview lists the document by fund name",
  );
  check(
    text().includes("Needs you") &&
      Array.from(document.querySelectorAll("a")).some(
        (a) => a.textContent === "Approve checklist C-2" && a.getAttribute("href") === `/reviews/${created.id}#checklist`,
      ),
    "Overview gives the document's next step and links to the right tab",
  );
  await act(async () => rootO.unmount());
  dom.window.location.hash = "";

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
  // Where the demo's round 1 stands on the Overview: the card's group, and the card itself.
  const round1Card = async () => {
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(React.createElement(Overview));
    });
    const link = () => document.querySelector(`.doc-card a[href^="/reviews/${demo.id}"]`);
    await waitFor(() => !!link(), "Overview with round 1");
    const seen = {
      group: link()?.closest("section")?.querySelector("h2")?.textContent,
      card: link()?.closest(".doc-card")?.textContent ?? "",
    };
    await act(async () => r.unmount());
    return seen;
  };
  let round1 = await round1Card();
  check(
    round1.group === "Waiting on the fund" && round1.card.includes("Waiting for the corrected file"),
    "an answered file that still holds its errors waits for the corrected file",
  );
  check(!round1.card.includes("Ready to digitize"), "it is not called ready to digitize");
  const f2 = new FormData();
  f2.set("actor", "UI Test");
  f2.set("sample", "kestrel-bay-subscription-booklet-v2");
  f2.set("format", "docx");
  f2.set("ai", "false");
  const r2 = await (await fetch("/api/reviews", { method: "POST", body: f2 })).json();
  round1 = await round1Card();
  check(
    round1.group === "Earlier versions" && round1.card.includes("Corrected file received"),
    "once the revised booklet is reviewed, round 1 moves to the earlier versions",
  );
  const root2 = createRoot(document.getElementById("root")!);
  await act(async () => {
    root2.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r2.id }) }));
  });
  check(
    await waitFor(() => text().includes("like items this fund has answered before"), "round 2 page"),
    "round 2 shows that some findings have earlier fund answers",
  );
  check(
    document.querySelectorAll(".precedent.recurring").length >= 1,
    "a problem the fund said was resolved but is still there is highlighted",
  );
  const mark = (start: string) =>
    Array.from(document.querySelectorAll(".finding-row button"))
      .find((b) => b.textContent?.startsWith(start))
      ?.querySelector(".m")?.textContent ?? "";
  check(mark("Management fee rate differs").includes("Said resolved, still here"), "the fee error is marked as said resolved, still here");
  check(
    mark('Defined term "General Partner"').includes("Similar to one answered before"),
    "the error in a new clause is only called similar to one answered before",
  );
  await click(buttons(/like items this fund has answered before/)[0], "line about earlier answers");
  check(rows() === 5, "the line about earlier answers filters the list to those findings");
  await click(
    Array.from(document.querySelectorAll(".finding-row button")).find((b) => b.textContent?.startsWith("Exhibit D")),
    "Exhibit D in the list",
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

  // Detection quality: the first blind run comes before today's scores, and each score says what it is.
  const cfg = await (await fetch("/api/config")).json();
  const { default: Quality } = await import("../app/evaluation/page");
  const rq = createRoot(document.getElementById("root")!);
  await act(async () => {
    rq.render(React.createElement(Quality));
  });
  check(
    await waitFor(() => document.querySelectorAll(".sample-score").length === 2, "Detection quality page"),
    "Detection quality shows one card for each sample (Word and PDF copies score the same)",
  );
  check(document.querySelector("h1")?.textContent === "The first blind run found 14 of 18 planted problems", "it opens with the blind run");
  check(
    text().indexOf("15 of 20 real") > 0 && text().indexOf("15 of 20 real") < text().indexOf("Today's checks, no longer blind"),
    "the blind figures come before today's scores",
  );
  check(
    Array.from(document.querySelectorAll(".sample-score")).every((c) => /No longer blind|Optimistic/.test(c.textContent ?? "")),
    "each of today's scores says why it is not a blind estimate",
  );
  check(text().includes("kestrel-bay-subscription-booklet") && text().includes("17 of 18 found"), "today's holdout score is shown");
  check(document.querySelectorAll(".sample-score .tally").length === 4, "found and real findings are drawn for each sample");
  await click(buttons("Re-run rule checks")[0], "Re-run rule checks");
  check(document.querySelectorAll(".sample-score").length === 2, "the scores come back after a re-run");
  if (cfg.aiSimulated) {
    await click(buttons("Run with AI findings file (not a live model)")[0], "Run with AI findings file");
    check(
      text().includes("not a measurement of gpt-6.2-sol") && text().includes("AI findings file (not a live model)"),
      "scores that include the findings file are labelled as such",
    );
  }
  await act(async () => rq.unmount());

  // Learning from funds: what funds confirmed, and the answers behind it.
  const { default: Learning } = await import("../app/learning/page");
  const rl = createRoot(document.getElementById("root")!);
  await act(async () => {
    rl.render(React.createElement(Learning));
  });
  check(
    await waitFor(() => /^Funds confirmed \d+ of the \d+ findings/.test(document.querySelector("h1")?.textContent ?? ""), "Learning page"),
    "Learning from funds opens with how many findings the funds confirmed",
  );
  check(text().includes("How often funds confirmed each check") && text().includes("Fund-answer eval"), "both parts of the loop are shown");
  check(text().includes("The app never changes its own checks"), "it says that the app never changes its own checks");
  const answerRows = () => document.querySelectorAll(".lines.answers > li").length;
  const total = (learning.precedents as unknown[]).length;
  const refused = (learning.precedents as { answer: { outcome: string } }[]).filter((p) => p.answer.outcome !== "resolved").length;
  check(answerRows() === refused, `the answers start with the ones that need no change (${refused})`);
  await click(buttons(/^All \d+$/)[0], "All answers");
  check(answerRows() === total, `all fund answers can be read (${total})`);
  await click(buttons("Re-run")[0], "Re-run");
  check(answerRows() === total, "the page keeps its place after a re-run");
  await act(async () => rl.unmount());

  // New review: the reviewer's name is asked for first, then the demo opens its review.
  const { default: NewReview } = await import("../app/new/page");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const opened: string[] = [];
  const router = { push: (to: string) => opened.push(to) } as unknown as React.ContextType<typeof AppRouterContext>;
  const saved = localStorage.getItem("legal-reviewer-actor") ?? "";
  localStorage.setItem("legal-reviewer-actor", "");
  const rn = createRoot(document.getElementById("root")!);
  await act(async () => {
    rn.render(React.createElement(AppRouterContext.Provider, { value: router }, React.createElement(NewReview)));
  });
  await settle("New review page");
  check(
    buttons("Review Word copy").length === 3 && buttons("Review PDF copy").length === 3,
    "New review offers the 3 samples in both formats",
  );
  check(text().includes("Anyone with the link to this app can read what you upload here."), "New review says who can read an upload");
  if (cfg.aiSimulated) check(text().includes("findings file, not a live model"), "New review says the AI findings come from a file");
  await click(buttons(/^Load demo round 1/)[0], "Load demo round 1");
  check(text().includes("Enter your name") && opened.length === 0, "nothing starts without a reviewer name");
  localStorage.setItem("legal-reviewer-actor", saved || "UI Test");
  await click(buttons(/^Load demo round 1/)[0], "Load demo round 1 with a name");
  check(opened.at(-1) === `/reviews/${demo.id}`, "the demo opens its review");
  await act(async () => rn.unmount());

  // With AI_PROVIDER=file on the server: the AI layer runs without a key and every screen says the
  // findings come from a file, not a live model.
  if (cfg.aiSimulated) {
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
    const openRow = (start: string) =>
      click(
        Array.from(document.querySelectorAll(".finding-row button")).find((b) => b.textContent?.startsWith(start)),
        `${start} in the list`,
      );
    await openRow("Two different standards for consent");
    check(text().includes("AI layer (file, not a live model)"), "an AI finding is labelled as coming from the file");
    check(
      Array.from(document.querySelectorAll(".finding-row .m")).filter((m) => m.textContent?.includes("AI, from file")).length === 3,
      "the 3 AI findings are labelled in the list too",
    );
    await openRow("Drawdown due date may be counted in calendar days");
    check(
      document.querySelector(".finding")?.textContent?.includes("Needs human review"),
      "the planted finding with a quote not in the document is marked needs human review",
    );
    check(buttons("Add to checklist").length === 0, "it cannot go on the checklist before a person has checked it");
    await click(buttons("I checked the document…")[0], "I checked the document…");
    await type(document.querySelector("textarea") as HTMLTextAreaElement, "Section 3.1, last sentence.");
    await click(buttons("The problem is real")[0], "The problem is real");
    check(
      buttons("Add to checklist").length === 1 && text().includes("Section 3.1, last sentence."),
      "after a person has checked it, it can go on the checklist",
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
