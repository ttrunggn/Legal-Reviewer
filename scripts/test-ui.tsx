// Clicks through the review screens in a simulated browser (jsdom) against a running server.
// Start the app first (npm run build && npm start -- -p 3123), then: npx tsx scripts/test-ui.tsx
// It checks that each screen renders, that buttons do what they say, and that the page shows
// the server's answer (including refusals) after each click. It does not check visual layout.
//
// Timing: instead of fixed pauses, every step waits until the page's requests to the server have
// all come back (and, for a new page, until its own text is on screen), up to UI_TIMEOUT_MS
// (default 60 s). A server that is slow the first time (cold start, or `next dev` compiling a page
// on first visit) then makes the test slower, not wrong.
import { readFile } from "node:fs/promises";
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

const SMALL_PACKAGE = [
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
].join("\n\n");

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

  const sectionButton = (start: string) =>
    Array.from(document.querySelectorAll(".section-row")).find((b) => b.textContent?.startsWith(start));
  const sectionRow = (start: string) => sectionButton(start)?.textContent ?? "";

  // Reading and signing a small package with nothing wrong in it, until the gate opens, and closing it again.
  async function readAndSign() {
    const { default: Page } = await import("../app/reviews/[id]/page");
    const f = new FormData();
    f.set("actor", "UI Test");
    f.set("ai", "false");
    f.set("file", new File([SMALL_PACKAGE], "alder-fund-subscription.txt", { type: "text/plain" }));
    const small = await (await fetch("/api/reviews", { method: "POST", body: f })).json();
    dom.window.location.hash = "#sections";
    check(small.id, `a small package without errors is reviewed ${small.error ?? ""}`);
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(React.createElement(Page, { params: Promise.resolve({ id: small.id }) }));
    });
    const list = () => document.querySelectorAll(".section-row:not(.whole)").length;
    check(await waitFor(() => list() > 0, "Read and sign"), "a contract opens on the list of sections to read and sign");
    const all = list();
    check(text().includes("The form can't be built yet"), "a document without findings is not ready by itself");
    check(text().includes(`${all} of ${all} sections to sign`), "the list says what is left");
    check(text().includes("Your name is typed, not checked"), "the page says that a typed name is not a real signature");
    check(document.querySelectorAll(".read-for li").length === 4, "each section names what the app does not check in it");
    await click(sectionButton("Whole contract"), "Whole contract");
    const items = () => Array.from(document.querySelectorAll(".items > li"));
    check(items().length === 26, "the whole package lists the 26 things to check");
    const itemText = (id: string) => items().find((x) => x.querySelector(".name")?.textContent?.startsWith(id))?.textContent ?? "";
    check(itemText("A2").includes("Checked, nothing found"), "an item the app checks whole reads as checked");
    check(
      itemText("E1").includes("Not checked") && itemText("E1").includes("No rule compares clauses for meaning"),
      "one it cannot check says so, and why",
    );
    check(itemText("D2").includes("Not checked") && itemText("D2").includes("six terms"), "one it checks in part is not called checked");
    check((buttons(/^Sign the whole contract/)[0] as HTMLButtonElement).disabled, "the package cannot be signed before the rest is done");
    await click(sectionButton("Opening pages"), "Opening pages");
    for (let i = 0; i < all; i++) await click(buttons("Sign as UI Test")[0], `sign section ${i + 1} of ${all}`);
    check(
      document.querySelectorAll(".section-row.done:not(.whole)").length === all,
      "every signature is counted, and the next section opened by itself each time",
    );
    check(text().includes("The form can't be built yet"), "the gate stays closed while the whole package is not checked");
    let hand = 0;
    while (buttons("I checked this").length > 0 && hand < 20) await click(buttons("I checked this")[0], `item ${++hand} checked by hand`);
    check(
      hand === 14 && itemText("E1").includes("Checked by UI Test"),
      `the ${hand} items the app cannot check whole carry a person's name`,
    );
    await click(buttons("Sign the whole contract as UI Test")[0], "Sign the whole contract");
    check(document.querySelector(".gate")?.textContent?.includes("The form can be built"), "the gate opens after the last signature");
    await click(sectionButton("Section 2"), "Section 2");
    check(text().includes("Signed by UI Test"), "a signed section shows who signed it");
    await click(buttons("Take the signature back…")[0], "Take the signature back…");
    await typeIn(document.querySelector('input[aria-label="Why take it back"]') as HTMLInputElement, "Read the wrong copy.");
    await click(buttons("Take it back")[0], "Take it back");
    check(
      text().includes("The form can't be built yet") && text().includes("The whole contract is not signed"),
      "taking one signature back closes the gate and drops the signature on the package",
    );
    await click(buttons(/^History/)[0], "Audit trail tab");
    check(
      ["Signed Section 2", "Checked E1", "Signed the whole contract", "no longer counts"].every((x) => text().includes(x)),
      "the audit trail holds every signature and why one was dropped",
    );
    await act(async () => r.unmount());
    dom.window.location.hash = "";
  }
  // The main path: the Legal team decides once, the fund answers by link and sends its corrected file, and
  // only what is still open comes back.
  async function legalFundAndBack() {
    const { default: Page } = await import("../app/reviews/[id]/page");
    const { default: FundPage } = await import("../app/fund/[token]/page");
    dom.window.location.hash = "";
    const f = new FormData();
    for (const [k, v] of [
      ["actor", "UI Test"],
      ["ai", "false"],
      ["sample", "lanternfield-subscription-agreement"],
      ["format", "docx"],
    ])
      f.set(k, v);
    const v1 = await (await fetch("/api/reviews", { method: "POST", body: f })).json();
    const show = async (page: React.ReactElement) => {
      const r = createRoot(document.getElementById("root")!);
      await act(async () => r.render(page));
      return r;
    };
    let r = await show(React.createElement(Page, { params: Promise.resolve({ id: v1.id }) }));
    check(
      await waitFor(() => text().includes("The rules found 24 possible problems"), "main view"),
      "a contract opens on what the Legal team has to do",
    );
    check(document.querySelectorAll(".tabs").length === 0, "without tabs");
    // View 1: the full contract with a note beside every problem.
    const notes = (re: RegExp) => Array.from(document.querySelectorAll(".side-note")).filter((x) => re.test(x.textContent ?? ""));
    const marked = () => document.querySelector("mark.here, .gap.here")?.textContent ?? "";
    check(document.querySelectorAll(".paper > .para").length > 90, "it opens on the full contract");
    check(
      (document.querySelector(".switch input") as HTMLInputElement).disabled && text().includes("The AI has not read this contract"),
      "without an AI reading there is no evidence to switch on",
    );
    check(notes(/^\d+Minimum commitment differs/).length === 2, "a problem in two places has a note at each");
    await click(notes(/^\d+Minimum commitment differs/)[0].querySelector(".note-head") ?? undefined, "Open the note");
    check(marked().startsWith("$1,000,000"), "its exact words are marked");
    await click(document.querySelector(".side-note.on .other") ?? undefined, "Go to the other place");
    check(marked().length > 0 && document.querySelectorAll(".side-note.on").length === 1, "one press goes to the other place");
    check((document.querySelector(".side-note.on .other")?.textContent ?? "").includes("$1,000,000"), "and the note there leads back");
    check(
      /^Missing here\..*Annex C/.test(Array.from(document.querySelectorAll(".gap")).at(-1)?.textContent ?? ""),
      "a missing annex has its place at the end of the file",
    );
    await click(
      Array.from(document.querySelectorAll(".side-note.on button")).find((b) => b.textContent === "Ask the fund"),
      "Decide beside the text",
    );
    check(notes(/^\d+Minimum commitment differs.*Will be asked/).length === 2, "the decision shows at both places");
    // View 2: only the problems. The same list, so the decision is there already.
    await click(buttons(/^Only the problems/)[0], "Only the problems");
    check(
      /Minimum commitment differs.*Will be asked/.test(document.querySelector(".q-line.done")?.textContent ?? ""),
      "and in the list of problems",
    );
    await click(
      Array.from(document.querySelectorAll(".q-line.done button")).find((b) => b.textContent === "Undo"),
      "Undo in the list",
    );
    await click(buttons("Annex A / Part E: see it in the contract")[0], "See a quote in the contract");
    check(marked().startsWith("Cayman Islands"), "a quote in the list opens the same words in the full contract");
    await click(buttons("See it in the list")[0], "Back to the list");
    const go = () => document.querySelector(".legal-go button") as HTMLButtonElement;
    check(go().disabled && text().includes("9 problems to decide"), "nothing can go to the fund while something is undecided");
    for (let i = 0; i < 9; i++)
      await click(
        Array.from(document.querySelectorAll(".legal section > .q-line button")).find((b) => b.textContent === "Ask the fund"),
        `ask about blocking problem ${i + 1}`,
      );
    await click(buttons(/^Set all 6 aside$/)[0], "Set the defined terms aside");
    while (buttons(/^Set (all \d+|it) aside$/).length > 0) await click(buttons(/^Set (all \d+|it) aside$/)[0], "Set the next kind aside");
    check(!go().disabled && /Approve 13 questions/.test(go().textContent ?? ""), `everything is decided: ${go().textContent}`);
    await click(go(), "Approve the questions");
    const link = (document.querySelector('input[aria-label="Link for the fund"]') as HTMLInputElement)?.value ?? "";
    check(/\/fund\/[0-9a-f]{64}$/.test(link), "the Legal team gets one link for the fund");
    await act(async () => r.unmount());

    r = await show(React.createElement(FundPage, { params: Promise.resolve({ token: link.split("/fund/")[1] }) }));
    check(await waitFor(() => text().includes("13 questions about your contract"), "the fund's page"), "the fund sees its questions");
    check(
      !text().includes("UI Test") && document.querySelectorAll("a").length === 0,
      "and nothing of the team's work, nor a way into the app",
    );
    const pick = document.querySelector('input[type="radio"]');
    check((buttons("Send the answers")[0] as HTMLButtonElement).disabled && !!pick, "it cannot send before every question is answered");
    await click(buttons("Fill in made-up answers")[0], "Fill in made-up answers");
    await typeIn(document.querySelector(".ask-name input") as HTMLInputElement, "Sam Reed");
    await click(buttons("Send the answers")[0], "Send the answers");
    check(text().includes("Now send the corrected contract"), "then it is asked for the corrected contract");
    await click(buttons("Send the made-up contract")[0], "Send the made-up contract");
    check(text().includes("Thank you"), "the corrected file is taken and checked");
    const back = document.querySelector('a[href^="/reviews/"]')?.getAttribute("href")?.split("/").pop() ?? "";
    await act(async () => r.unmount());

    r = await show(React.createElement(Page, { params: Promise.resolve({ id: back }) }));
    check(
      await waitFor(() => text().includes("against the fund's 13 answers"), "the corrected file"),
      "the app says it checked the file against the answers",
    );
    check(text().includes("12 settled. 1 back to the Legal team."), "what matches closes by itself, and one question comes back");
    await click(buttons(/^Only the problems/)[0], "Only the problems, again");
    check(
      document.querySelectorAll(".legal section > .q-line").length === 1 && text().includes("The fund said: Annex C is attached"),
      "with what the fund said about it",
    );
    await click(buttons("Ask again")[0], "Ask again");
    await click(go(), "Approve the question");
    check(text().includes("Send this link to the fund"), "and it can go to the fund again");
    await act(async () => r.unmount());
    const gone = await fetch(`/api/fund/${"0".repeat(64)}`);
    check(gone.status === 404, "a made-up link opens nothing");
  }
  const typeIn = async (el: HTMLInputElement | null, value: string) => {
    if (!el) return;
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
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
  dom.window.location.hash = "#findings"; // the list of findings first; reading and signing comes further down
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
  check(text().includes("9 problems to settle first"), "review starts blocked, and says by how many findings");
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
  await click(document.querySelector('[aria-label="Next problem"]') ?? undefined, "Next finding");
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
  await click(buttons("Ask the fund")[0], "Ask the fund");
  check(rows() === openBefore - 1, "the finding leaves the open list");
  check(title() === second, "the next finding opens by itself after a decision");
  await click(buttons("Undo")[0], "Undo");
  check(rows() === openBefore && title().startsWith("Minimum commitment"), "Undo puts the finding back and opens it");
  await click(buttons("Ask the fund")[0], "Add to checklist again");
  await click(buttons(/^Questions for the fund/)[0], "Checklist tab");
  check(
    text().includes("Questions for the fund, C-1") && text().includes("The Legal team has not approved it yet"),
    "the finding starts draft checklist C-1",
  );
  check(dom.window.location.hash === "#checklist", "the open tab is kept in the address");
  check(
    buttons(/Preview email/).length === 0 && !text().includes("Download email draft") && !text().includes("Printable list"),
    "a draft cannot be exported before approval",
  );
  await click(buttons(/^Details and filters/)[0], "Findings tab");
  check(rows() === openBefore - 1, "the finding is not back in the open list");

  // Dismiss needs a reason; an empty reason is refused and the refusal is shown.
  await click(buttons("Not a problem…")[0], "Not a problem…");
  await click(buttons("Close it with this reason")[0], "Dismiss (empty reason)");
  check(text().includes("Say why this is not a problem"), "empty dismissal reason is refused with a message");
  await type(document.querySelector("textarea") as HTMLTextAreaElement, "Wording is intended.");
  await click(buttons("Close it with this reason")[0], "Dismiss with reason");
  check(rows() === openBefore - 2, "dismissed finding leaves the open list");
  check(!text().includes("Say why this is not a problem"), "the refusal message is gone");
  await click(buttons(/^Decided/)[0], "Decided");
  check(rows() === 2 && text().includes("Will be asked"), "decided findings are listed with where they stand");
  await click(document.querySelectorAll(".finding-row button")[1], "the dismissed finding");
  check(text().includes("Wording is intended."), "a dismissed finding shows who dismissed it and why");
  check(buttons("Reopen").length === 1, "a dismissed finding can be reopened");
  await click(buttons(/^To decide/)[0], "To decide");

  // Everything else goes on the same draft checklist.
  await click(buttons("Select all shown")[0], "Select all shown");
  const addBtn = buttons(/Ask the fund about the selected \(\d+\)/)[0];
  check(addBtn?.textContent?.includes(`(${openBefore - 2})`), `all open findings selected: ${addBtn?.textContent}`);
  await click(addBtn, "Add selected to checklist");
  check(document.querySelectorAll(".group-title").length === 3, "checklist shows the three groups (add, clarify, correct)");
  check(text().includes("To add or complete") && text().includes("To clarify") && text().includes("To correct"), "group titles shown");
  check(!text().includes("Questions for the fund, C-2"), "added items join the existing draft instead of a new checklist");

  // Remove one item from the draft: it goes back to open.
  await click(buttons("Do not ask this")[0], "Do not ask this");
  await click(buttons("Approve for sending")[0], "Approve for sending");
  check(text().includes("Approved, ready to send"), "checklist approved");
  check(text().includes("Download email draft (.eml)") && text().includes("Printable list"), "an approved checklist can be exported");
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
  check(text().includes("Waiting for the fund"), "checklist marked as sent");
  await click(buttons(/^Details and filters/)[0], "Findings tab");
  check(text().includes("to settle first"), "still blocked while the fund has not answered");
  await click(buttons(/^Questions for the fund/)[0], "Checklist tab");

  // Record the fund's answers on every item.
  let n = 0;
  while (buttons("Resolved by fund").length > 0 && n < 40) {
    const areas = Array.from(document.querySelectorAll("textarea")) as HTMLTextAreaElement[];
    await type(areas[0], "Fund sent revised wording.");
    await click(buttons(n % 4 === 3 ? "No change needed" : "Resolved by fund")[0], `record answer ${++n}`);
  }
  check(text().includes("The fund has answered"), `all ${n} fund answers recorded`);

  // The removed item is still open, so it can go on a second checklist.
  await click(buttons(/^Details and filters/)[0], "Findings tab");
  check(rows() === 1, "the removed item is open again");
  await click(buttons("Ask the fund")[0], "Add the last item");
  check(text().includes("Every problem is decided."), "the list says when nothing is left to decide");
  check(buttons("Approve the questions").length === 1, "and that the last question still has to be approved");
  await click(buttons(/^Questions for the fund/)[0], "Checklist tab");
  check(text().includes("Questions for the fund, C-2"), "a second round starts checklist C-2");
  await click(buttons(/^Investor paths/)[0], "Investor paths tab");
  check(
    text().includes("kinds of investor hit a problem") && document.querySelectorAll(".step.bad").length > 0,
    "investor paths tab shows paths with problems marked",
  );
  await click(buttons(/^History/)[0], "Audit trail tab");
  check(
    ["Marked C-1 as sent", "Closed as not a problem", "UI Test"].every((x) => text().includes(x)),
    "audit trail lists the decisions with the reviewer's name",
  );
  await act(async () => root.unmount());

  await legalFundAndBack();

  // The first page lists the contracts by who has to act, each with one next step.
  const { Contracts: Overview } = await import("../app/contracts");
  const rootO = createRoot(document.getElementById("root")!);
  await act(async () => {
    rootO.render(React.createElement(Overview));
  });
  check(
    await waitFor(() => text().includes("Lanternfield Growth Partners II"), "Overview page"),
    "Overview lists the document by fund name",
  );
  check(
    text().includes("Your team's turn") &&
      Array.from(document.querySelectorAll("a")).some(
        (a) => a.textContent === "Approve the questions" && a.getAttribute("href") === `/reviews/${created.id}`,
      ),
    "Overview gives the document's next step and links to the right tab",
  );
  await act(async () => rootO.unmount());
  dom.window.location.hash = "";
  await readAndSign();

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
  const demoReview = (await (await fetch(`/api/reviews/${demo.id}`)).json()).review;
  const demoAnswers = demoReview.checklists.flatMap((c: { responses: object }) => Object.keys(c.responses)).length;
  check(demoAnswers === 22, `the sample's 22 fund answers are there once (${demoAnswers})`);
  // Where the demo's round 1 stands on the Overview: the card's group, and the card itself.
  const round1Card = async () => {
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(React.createElement(Overview));
    });
    const link = () => document.querySelector(`.doc-card a[href^="/reviews/${demo.id}"]`);
    await waitFor(() => !!link(), "Overview with round 1");
    const seen = {
      group: link()?.closest("section")?.querySelector("h3")?.textContent,
      card: link()?.closest(".doc-card")?.textContent ?? "",
    };
    await act(async () => r.unmount());
    return seen;
  };
  let round1 = await round1Card();
  check(
    round1.group === "Waiting for the fund" && round1.card.includes("Waiting for the corrected file"),
    "an answered file that still holds its errors waits for the corrected file",
  );
  check(!round1.card.includes("The form can be built"), "it is not called ready to digitize");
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
  // Reading round 2: signatures stay where nothing changed, and the other sections show only what did.
  const rootR = createRoot(document.getElementById("root")!);
  await act(async () => {
    dom.window.location.hash = "#sections";
    rootR.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r2.id }) }));
  });
  check(
    await waitFor(() => document.querySelectorAll(".section-row.done").length === 1, "round 2, reading"),
    "round 2 keeps 1 signature of round 1",
  );
  check(sectionRow("Exhibit B").includes("Kept"), "it is the one on the section where nothing changed");
  check(sectionRow("Section 5").includes("passages to read again"), "a changed section says how much there is to read again");
  await click(sectionButton("Section 5"), "Section 5");
  check(
    document.querySelectorAll(".passage").length === 3 && text().includes("Exhibit A changed") && !!document.querySelector(".passage del"),
    "it shows the sentences that depend on a changed exhibit, and the clause that is gone",
  );
  await click(buttons("Whole section")[0], "Whole section");
  check(document.querySelectorAll(".reading .doc p[data-para]").length === 3, "the whole section is one click away");
  await click(sectionButton("Exhibit A"), "Exhibit A");
  check(
    text().includes("this section cannot be signed yet") && buttons("Mark as read").length === 1,
    "a blocking finding keeps it unsigned",
  );
  await act(async () => rootR.unmount());

  dom.window.location.hash = "#findings";
  const root2 = createRoot(document.getElementById("root")!);
  await act(async () => {
    root2.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r2.id }) }));
  });
  check(
    await waitFor(() => text().includes("like ones this fund has answered before"), "round 2 page"),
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
  await click(buttons(/like ones this fund has answered before/)[0], "line about earlier answers");
  check(rows() === 3, "the line about earlier answers filters the list to those findings");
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

  // Adding a contract: the person's name is asked for first, then a file or a sample opens its page.
  const cfg = await (await fetch("/api/config")).json();
  const { default: AddContract } = await import("../app/new/page");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const opened: string[] = [];
  const router = { push: (to: string) => opened.push(to) } as unknown as React.ContextType<typeof AppRouterContext>;
  const saved = localStorage.getItem("legal-reviewer-actor") ?? "";
  localStorage.setItem("legal-reviewer-actor", "");
  const showAdd = async () => {
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(React.createElement(AppRouterContext.Provider, { value: router }, React.createElement(AddContract)));
    });
    await settle("Add a contract");
    return r;
  };
  let rn = await showAdd();
  check(buttons("Open the Word file").length === 2 && buttons("Open the PDF").length === 2, "2 samples can be opened in both formats");
  check(text().includes("anyone with the link to this app can open what you add"), "it says who can open what is added");
  const box = () => document.querySelector<HTMLInputElement>("input[type=checkbox]");
  if (cfg.ai) {
    check(box()?.checked && text().includes(`Its text is sent to ${cfg.ai}`), "the AI is on, and it says where the text goes");
    check(/AI readings left today: \d+ of 3/.test(text()), "and how many readings are left today");
    await click(box() ?? undefined, "Leave the AI out");
    check(!box()?.checked && text().includes("only the rules look at it"), "the AI can be left out for a file");
  } else check(!box() && text().includes("The AI can't read your file yet"), "without a key it says that the AI cannot read the file");
  await click(buttons(/^1\. Open the first version/)[0], "Open the first version");
  check(text().includes("Enter your name") && opened.length === 0, "nothing starts without a name");
  localStorage.setItem("legal-reviewer-actor", saved || "UI Test");
  await click(buttons(/^1\. Open the first version/)[0], "Open the first version with a name");
  check(opened.at(-1) === `/reviews/${demo.id}`, "the answered sample opens its page");
  await act(async () => rn.unmount());
  rn = await showAdd(); // the page before keeps its buttons off while the contract opens
  await click(buttons("Open the Word file")[0], "Open a sample");
  const fromSample = opened.at(-1)!.split("/").pop()!;
  await act(async () => rn.unmount());

  // A sample opens with its saved AI result at once, with or without a key.
  {
    const r3 = { id: fromSample };
    // The switch in the full contract: off when the page opens, then the evidence of what the AI finds fine.
    dom.window.location.hash = "";
    const root4 = createRoot(document.getElementById("root")!);
    await act(async () => {
      root4.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r3.id }) }));
    });
    const toggle = () => document.querySelector(".switch input") as HTMLInputElement;
    check(await waitFor(() => !!toggle(), "the switch"), "the full contract has a switch for what the AI finds fine");
    check(!toggle().checked && !toggle().disabled && !document.querySelector(".w-fine"), "it is off when the page opens");
    await click(toggle(), "Show what the AI finds fine");
    check(
      document.querySelectorAll(".side-note.w-fine").length === 23 && document.querySelectorAll("mark.w-fine").length > 23,
      "23 things found fine, with their words marked",
    );
    check(
      /Not in the contract \(13\).*Not checked by the AI \(8\)/.test(document.querySelector(".evidence")?.textContent ?? ""),
      "what is not in the contract and what nobody read are kept apart",
    );
    check(!/not a live|prepared for the sample|from file/i.test(text()), "without a word about how they were made");
    await click(document.querySelector(".side-note.w-fine .note-head") ?? undefined, "Open one of them");
    check(/The AI finds this fine/.test(document.querySelector(".side-note.on")?.textContent ?? ""), "it says what it compared");
    await click(toggle(), "Switch it off");
    check(!document.querySelector(".w-fine"), "and off again");
    await act(async () => root4.unmount());

    dom.window.location.hash = "#findings";
    const root3 = createRoot(document.getElementById("root")!);
    await act(async () => {
      root3.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r3.id }) }));
    });
    check(
      await waitFor(() => text().includes("The AI has read it"), "a sample with its AI result"),
      "the page says that the AI has read the contract",
    );
    const openRow = (start: string) =>
      click(
        Array.from(document.querySelectorAll(".finding-row button")).find((b) => b.textContent?.startsWith(start)),
        `${start} in the list`,
      );
    await openRow("Two different standards for consent");
    check(text().includes("Found by the AI"), "a problem says that the AI found it");
    check(
      Array.from(document.querySelectorAll(".finding-row .m")).filter((m) => /^(AI|.*· AI)/.test(m.textContent ?? "")).length === 3,
      "the 3 problems of the AI are labelled in the list too",
    );
    await openRow("Drawdown due date may be counted in calendar days");
    check(
      document.querySelector(".finding")?.textContent?.includes("Words not in the contract"),
      "a problem with quoted words that are not in the contract is marked",
    );
    check(buttons("Ask the fund").length === 0, "it cannot go on the checklist before a person has checked it");
    await click(buttons("I checked the document…")[0], "I checked the document…");
    await type(document.querySelector("textarea") as HTMLTextAreaElement, "Section 3.1, last sentence.");
    await click(buttons("The problem is real")[0], "The problem is real");
    check(
      buttons("Ask the fund").length === 1 && text().includes("Section 3.1, last sentence."),
      "after a person has checked it, it can go on the checklist",
    );
    await act(async () => root3.unmount());
  }

  // With a live model (here the stand-in of scripts/fake-model.ts, named in FAKE_MODEL): the review opens
  // with the rule findings, says that the AI is still reading, and says so plainly when it fails.
  if (cfg.ai && process.env.FAKE_MODEL) {
    const behave = (b: object) => realFetch(`${process.env.FAKE_MODEL}/behave`, { method: "POST", body: JSON.stringify(b) });
    const open = async (name: string) => {
      const f = new FormData();
      const bytes = await readFile(`samples/${name}`);
      for (const [k, v] of Object.entries({ actor: "UI Test", ai: "true" })) f.set(k, v);
      f.set("file", new File([new Uint8Array(bytes)], name));
      const { id } = await (await fetch("/api/reviews", { method: "POST", body: f })).json();
      dom.window.location.hash = "#findings";
      const r = createRoot(document.getElementById("root")!);
      await act(async () => {
        r.render(React.createElement(ReviewPage, { params: Promise.resolve({ id }) }));
      });
      await waitFor(() => rows() > 0, "a file read by the live AI");
      return { id, close: () => act(async () => r.unmount()) };
    };
    const line = () => document.querySelector(".ai-line")?.textContent ?? "";

    await behave({ delayMs: 3000, answer: "findings" });
    const first = await open("lanternfield-subscription-agreement.docx");
    const ruleRows = rows();
    check(line().includes("The AI is still reading this contract"), "the page says that the AI is still reading");
    check(ruleRows > 10 && !document.querySelector(".finding-row .m")?.textContent?.includes("AI"), "the rule findings are there already");
    check(await waitFor(() => line().includes("The AI has finished reading"), "the AI findings"), "the page says when the AI has finished");
    check(rows() === ruleRows + 3, "the AI findings are added to the list without a reload");
    check(/The AI has read it \(fake-\w+/.test(text()), "and it names the model that read it");
    await first.close();

    const again = await open("lanternfield-subscription-agreement.docx");
    check(
      rows() === ruleRows + 3 && text().includes("It had read the same text on"),
      "the same text added again uses the earlier reading at once",
    );
    await again.close();

    await behave({ delayMs: 0, answer: "server-error" });
    const failed = await open("kestrel-bay-subscription-booklet.docx");
    check(
      await waitFor(() => line().includes("The AI has not read this contract"), "the failed reading"),
      "a failed reading is shown as not read",
    );
    check(line().includes("nobody has looked for problems"), "and says what that means");
    await click(buttons("Go on without the AI…")[0], "Go on without the AI…");
    check(buttons("Go on without the AI")[0]?.hasAttribute("disabled"), "going on without the AI needs a reason");
    await click(buttons("Cancel")[0], "Cancel");
    await behave({ delayMs: 0, answer: "findings" });
    await click(buttons("Ask the AI again")[0], "Ask the AI again");
    check(await waitFor(() => line().includes("The AI has finished reading"), "the second try"), "asking again reads the document");
    await failed.close();
  } else console.log("(No live model: see scripts/fake-model.ts to check the live AI screens too)");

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
