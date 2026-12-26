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
  // The notes beside the contract, by their words, and the buttons of the one that is open.
  const notes = (re: RegExp) => Array.from(document.querySelectorAll(".side-note")).filter((x) => re.test(x.textContent ?? ""));
  const openNote = (re: RegExp, what: string) => click(notes(re)[0]?.querySelector(".note-head") ?? undefined, what);
  const noteText = () => document.querySelector(".side-note.on")?.textContent ?? "";
  const inNote = (label: string | RegExp) =>
    Array.from(document.querySelectorAll(".side-note.on button")).find((x) =>
      typeof label === "string" ? x.textContent === label : label.test(x.textContent ?? ""),
    );
  const noteBox = () => document.querySelector(".side-note.on textarea") as HTMLTextAreaElement;
  const problems = () => Number(/marked (\d+) possible problem/.exec(text())?.[1] ?? 0);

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
      await waitFor(() => text().includes("Read the contract. The rules marked 24 possible problems in it"), "main view"),
      "a contract opens on what the Legal team has to do",
    );
    check(document.querySelectorAll(".tabs").length === 0, "without tabs");
    check(
      buttons(/^Only the problems/).length === 0 && text().includes("read the whole contract, not only what is marked"),
      "and on reading it",
    );
    // The full contract with a note beside every problem.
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
    await click(inNote("Undo"), "Undo in the note");
    check(notes(/^\d+Minimum commitment differs.*Will be asked/).length === 0, "and can be taken back there");
    const go = () => document.querySelector(".legal-go button.big") as HTMLButtonElement;
    check(go().disabled && text().includes("9 problems to decide"), "nothing can go to the fund while something is undecided");
    // Everything is decided from the notes, one undecided problem after the other. A small thing brings the others
    // of its kind along.
    let [asked, kinds] = [0, 0];
    for (let n = 0; n < 30 && buttons("Go to the next one").length > 0; n++) {
      await click(buttons("Go to the next one")[0], "Go to the next one");
      const together = inNote(/^Set all \d+ aside$/);
      if (together || inNote("Set it aside")) {
        kinds++;
        await click(together ?? inNote("Set it aside"), `Decide small things: ${together?.textContent ?? "one alone"}`);
      } else {
        asked++;
        await click(inNote("Ask the fund"), `Ask about problem ${asked}`);
      }
    }
    check(asked === 9 && kinds === 3, `9 problems and 3 kinds of small things, each decided once (${asked}, ${kinds})`);
    check(!go().disabled && /Approve 13 questions/.test(go().textContent ?? ""), `everything is decided: ${go().textContent}`);
    await click(go(), "Approve the questions");
    const link = (document.querySelector('input[aria-label="Link for the fund"]') as HTMLInputElement)?.value ?? "";
    check(/\/fund\/[0-9a-f]{64}$/.test(link), "the Legal team gets one link for the fund");
    await openNote(/Set aside$/, "A small thing set aside");
    check(!!inNote("Open it again"), "what was closed can still be opened again while the fund answers");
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
    check(text().includes("1 problem not settled by the fund's answer"), "and it is counted by itself");
    await click(buttons("Go to the next one")[0], "Go to what came back");
    check(
      notes(/Not settled by the fund's answer/).length > 0 && text().includes("The fund said: Annex C is attached"),
      "its note says so, with what the fund said about it",
    );
    await click(inNote("Ask again"), "Ask again");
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
  dom.window.location.hash = "#findings"; // the address of a page that is gone: a list of only the problems
  const root = createRoot(document.getElementById("root")!);
  await act(async () => {
    root.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: created.id }) }));
  });
  check(await waitFor(() => text().includes("lanternfield-subscription-agreement.docx"), "review page"), "review page shows the file name");
  check(
    document.querySelector("h1")?.textContent === "Lanternfield Growth Partners II",
    "the page is titled with the fund's name, read from the document",
  );
  check(document.querySelectorAll(".paper > .para").length > 90, "an old address opens the full contract");
  check(
    Array.from(document.querySelectorAll(".more-views button"))
      .map((x) => x.textContent)
      .join() === "Read and sign,Questions for the fund,Investor paths,History",
    "and there is no list of only the problems behind it",
  );
  const more = (name: string) =>
    click(
      Array.from(document.querySelectorAll(".more-views button, .tabs button")).find((x) => x.textContent === name),
      name,
    );
  const back = () => click(buttons("‹ Back")[0], "Back to the contract");

  // One question, taken back in its note and asked again.
  await openNote(/^\d+Minimum commitment differs/, "The note of the minimum commitment");
  check(
    /Marked by the rules: (plain from the text|depends on what the parties meant|early warning)\./.test(noteText()),
    "a note says who marked it and how sure that is",
  );
  await click(inNote("Ask the fund"), "Ask the fund");
  check(noteText().includes("Will be asked.") && noteText().includes("UI Test,"), "a decision shows who took it");
  await click(inNote("Undo"), "Undo");
  await click(inNote("Ask the fund"), "Ask the fund again");
  await more("Questions for the fund");
  check(
    text().includes("Questions for the fund, C-1") && text().includes("The Legal team has not approved it yet"),
    "the question starts draft list C-1",
  );
  check(dom.window.location.hash === "#checklist", "the open tab is kept in the address");
  check(
    buttons(/Preview email/).length === 0 && !text().includes("Download email draft") && !text().includes("Printable list"),
    "a draft cannot be exported before approval",
  );
  await back();
  check(dom.window.location.hash === "" && text().includes("8 problems to decide"), "Back goes to the contract, with one less to decide");

  // Closing a problem needs a reason; it stays in the note, with the way back.
  await click(document.querySelector(".side-note.w-must .note-head") ?? undefined, "A problem that must be settled");
  await click(inNote("Not a problem…"), "Not a problem…");
  check((inNote("Close it") as HTMLButtonElement).disabled, "a problem cannot be closed without a reason");
  await type(noteBox(), "Wording is intended.");
  await click(inNote("Close it"), "Close it");
  check(/Not a problem\. Wording is intended\. UI Test, /.test(noteText()), "a closed problem shows who closed it and why");
  await click(inNote("Undo"), "Undo");
  check(!!inNote("Not a problem…"), "and can be opened again");
  await click(inNote("Not a problem…"), "Not a problem…");
  await type(noteBox(), "Wording is intended.");
  await click(inNote("Close it"), "Close it again");

  // What does not stop the form can go ahead with a condition, from its note.
  const worth = document.querySelector(".side-note.w-worth .note-head");
  await click(worth ?? undefined, "A problem worth asking about");
  await click(inNote("Go ahead with a condition…"), "Go ahead with a condition…");
  await type(noteBox(), "The form asks for it as free text.");
  await click(inNote("Go ahead with this condition"), "Go ahead with this condition");
  check(
    noteText().includes("Goes ahead with a condition. The form asks for it as free text."),
    "the condition is written down in the note",
  );
  await click(inNote("Undo"), "Undo");
  check(noteText().includes("Will be asked"), "and can be taken back");

  // Everything else that has to be decided goes on the same draft list.
  for (let n = 0; n < 30 && buttons("Go to the next one").length > 0; n++) {
    await click(buttons("Go to the next one")[0], "Go to the next one");
    await click(inNote(/^Ask the fund about all \d+$/) ?? inNote("Ask the fund"), `Ask the fund, ${n + 1}`);
  }
  await more("Questions for the fund");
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
  check(text().includes("to settle first"), "still blocked while the fund has not answered");

  // Record the fund's answers on every item.
  let n = 0;
  while (buttons("Resolved by fund").length > 0 && n < 40) {
    const areas = Array.from(document.querySelectorAll("textarea")) as HTMLTextAreaElement[];
    await type(areas[0], "Fund sent revised wording.");
    await click(buttons(n % 4 === 3 ? "No change needed" : "Resolved by fund")[0], `record answer ${++n}`);
  }
  check(text().includes("The fund has answered"), `all ${n} fund answers recorded`);

  // The removed item is still open, so it can go on a second checklist.
  await back();
  check(/Before you send: 1 (problem to decide|small thing)/.test(text()), "the question taken off is open again");
  await openNote(/The fund corrected it$/, "A problem the fund has answered");
  check(
    noteText().includes("The fund corrected it. Fund sent revised wording. UI Test,") && !!inNote("Undo"),
    "a note shows the fund's answer, who wrote it down, and the way back",
  );
  await click(buttons("Go to the next one")[0], "Go to the question taken off");
  await click(inNote("Ask the fund"), "Ask the fund");
  check(text().includes("Everything is decided."), "the page says when nothing is left to decide");
  check(
    /^Approve \d+ questions and get the link$/.test(document.querySelector(".legal-go button.big")?.textContent ?? ""),
    "and what goes to the fund next",
  );
  await more("Questions for the fund");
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
        (a) => /^Check \d+ problems?$/.test(a.textContent ?? "") && a.getAttribute("href") === `/reviews/${created.id}`,
      ),
    "Overview gives the document's next step and links to it",
  );
  await act(async () => rootO.unmount());
  dom.window.location.hash = "";
  await readAndSign();

  // Closed loop: open the answered sample, then look at the corrected file and the fund's earlier answers.
  const openAnswered = async () =>
    (
      await fetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actor: "" }) })
    ).json();
  const demo = await openAnswered();
  check(demo.id && demo.first, "the answered sample opens without a name");
  const corrected = (await (await fetch(`/api/reviews/${demo.id}`)).json()).review;
  const settled = (corrected.answers?.checks ?? []).filter((c: { result: string }) => c.result === "settled").length;
  check(corrected.answers?.checks.length === 22 && settled === 14, `its page starts with the fund's 22 answers, ${settled} settled`);
  check(corrected.createdBy === "Guest", "and it is recorded as opened by a guest");
  const again = await openAnswered();
  check(again.first === demo.first && again.id !== demo.id, "opening it again starts afresh, with one copy of the first version");
  const demoReview = (await (await fetch(`/api/reviews/${demo.first}`)).json()).review;
  const demoAnswers = demoReview.checklists.flatMap((c: { responses: object }) => Object.keys(c.responses)).length;
  check(demoAnswers === 22, `the sample's 22 fund answers are there once (${demoAnswers})`);
  const rootE = createRoot(document.getElementById("root")!);
  await act(async () => {
    rootE.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: demo.first }) }));
  });
  await waitFor(() => text().includes("The fund has sent a newer file"), "the earlier file");
  await openNote(/The fund corrected it$/, "A problem the fund has answered");
  check(
    noteText().includes("The fund corrected it.") && !inNote("Undo") && !inNote("Open it again"),
    "after a newer file the notes of the earlier one only show what was decided",
  );
  await act(async () => rootE.unmount());
  const f2 = new FormData();
  f2.set("actor", "UI Test");
  f2.set("sample", "kestrel-bay-subscription-booklet-v2");
  f2.set("format", "docx");
  f2.set("ai", "false");
  const r2 = await (await fetch("/api/reviews", { method: "POST", body: f2 })).json();
  const rootF = createRoot(document.getElementById("root")!);
  await act(async () => {
    rootF.render(React.createElement(Overview));
  });
  const firstCard = () => document.querySelector(`.doc-card a[href^="/reviews/${demo.first}"]`);
  await waitFor(() => !!firstCard(), "Overview with the first version");
  check(
    firstCard()?.closest("section")?.querySelector("h3")?.textContent === "Earlier versions" &&
      !!firstCard()?.closest(".doc-card")?.textContent?.includes("Corrected file received"),
    "the first version is with the earlier versions",
  );
  await act(async () => rootF.unmount());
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
  // From a section, and from the list for the whole contract, a problem opens at its note in the full text.
  await click(buttons("Open its note in the contract")[0], "Open its note in the contract");
  check(
    document.querySelectorAll(".paper > .para").length > 50 && document.querySelectorAll(".side-note.on").length === 1,
    "it opens the full contract, at that note",
  );
  check(dom.window.location.hash === "", "at the contract's own address");
  await more("Read and sign");
  await click(sectionButton("Whole contract"), "Whole contract");
  const named = document.querySelector(".items .name .link");
  await click(named ?? undefined, "A problem in the list of things to check");
  check(noteText().includes(named?.textContent ?? "-"), "a problem in the list for the whole contract does the same");
  await act(async () => rootR.unmount());

  // The fund's earlier answers, in the notes.
  const root2 = createRoot(document.getElementById("root")!);
  await act(async () => {
    root2.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r2.id }) }));
  });
  check(await waitFor(() => notes(/./).length > 0, "round 2 page"), "round 2 opens on the full contract");
  await openNote(/^\d+Management fee rate differs/, "The management fee");
  check(
    noteText().includes("Not settled by the fund's answer") && noteText().includes("The fund said:"),
    "a problem the fund said was corrected but is still there says so, with what the fund said",
  );
  await openNote(/^\d+Defined term "General Partner"/, "General Partner");
  check(
    noteText().includes("Similar to one answered before") && noteText().includes("the fund resolved a similar error in another clause"),
    "the error in a new clause is only called similar to one answered before",
  );
  await openNote(/^\d+Exhibit D/, "Exhibit D");
  await click(inNote("It is settled…"), "It is settled…");
  check(noteBox()?.value.startsWith("The fund answered before: "), "a no-change answer is ready as the reason, for a person to confirm");
  await act(async () => root2.unmount());

  // Adding a contract: a sample opens without a name; a file of one's own asks for it beside the button.
  const cfg = await (await fetch("/api/config")).json();
  const { default: AddContract } = await import("../app/new/page");
  const { AskName } = await import("../app/components/ask-name");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const opened: string[] = [];
  const router = { push: (to: string) => opened.push(to) } as unknown as React.ContextType<typeof AppRouterContext>;
  const saved = localStorage.getItem("legal-reviewer-actor") ?? "";
  localStorage.setItem("legal-reviewer-actor", "");
  const showAdd = async () => {
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(
        React.createElement(AppRouterContext.Provider, { value: router }, React.createElement(AddContract), React.createElement(AskName)),
      );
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
  await click(buttons("Open the corrected file")[0], "Open the answered sample");
  check(opened.length === 1 && !document.querySelector(".error"), "the answered sample opens without a name");
  await act(async () => rn.unmount());
  rn = await showAdd(); // the page before keeps its buttons off while the contract opens
  const nameBox = () => document.querySelector<HTMLInputElement>(".ask-here input");
  const choose1 = document.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(choose1, "files", { value: [new File([SMALL_PACKAGE], "alder-two.txt", { type: "text/plain" })] });
  await act(async () => {
    choose1.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  if (box()?.checked) await click(box() ?? undefined, "Leave the AI out");
  await click(buttons("Check this contract")[0], "Check this contract");
  check(!!nameBox() && document.activeElement === nameBox() && opened.length === 1, "a file of one's own asks for a name first, in place");
  await click(buttons("Cancel")[0], "Cancel");
  check(!nameBox() && opened.length === 1, "Cancel leaves everything as it was");
  await click(buttons("Check this contract")[0], "Check this contract, again");
  await typeIn(nameBox(), "UI Test");
  await click(buttons("Continue")[0], "Continue");
  check(!nameBox() && opened.length === 2, "with a name it goes on by itself");
  const own = (await (await fetch(`/api/reviews/${opened.at(-1)!.split("/").pop()}`)).json()).review;
  check(own?.createdBy === "UI Test", "and the contract is added under that name");
  await act(async () => rn.unmount());
  localStorage.setItem("legal-reviewer-actor", "");
  rn = await showAdd();
  await click(buttons("Open the Word file")[0], "Open a sample");
  const fromSample = opened.at(-1)!.split("/").pop()!;
  await act(async () => rn.unmount());
  // The first decision on a sample opened without a name asks for it beside the button, and is then saved.
  {
    dom.window.location.hash = "";
    const r = createRoot(document.getElementById("root")!);
    await act(async () => {
      r.render(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(ReviewPage, { params: Promise.resolve({ id: fromSample }) }),
          React.createElement(AskName),
        ),
      );
    });
    await waitFor(() => buttons("Go to the next one").length > 0, "a sample opened without a name");
    await click(buttons("Go to the next one")[0], "Go to the first problem to decide");
    const decide = () => Array.from(document.querySelectorAll<HTMLButtonElement>(".side-note.on .note-body button"));
    await click(
      decide().find((x) => x.textContent === "Change the question" || x.textContent === "Ask the fund"),
      "Decide without a name",
    );
    if (!nameBox())
      await click(
        decide().find((x) => x.textContent === "Save the question"),
        "Save the question",
      );
    check(!!nameBox(), "a decision asks for a name");
    await typeIn(nameBox(), "Lee Park");
    await click(buttons("Continue")[0], "Continue");
    const now = (await (await fetch(`/api/reviews/${fromSample}`)).json()).review;
    check(now.createdBy === "Guest" && now.audit.at(-1).actor === "Lee Park", "it is saved under that name");
    await act(async () => r.unmount());
  }
  localStorage.setItem("legal-reviewer-actor", saved || "UI Test");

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

    const root3 = createRoot(document.getElementById("root")!);
    await act(async () => {
      root3.render(React.createElement(ReviewPage, { params: Promise.resolve({ id: r3.id }) }));
    });
    check(
      await waitFor(() => text().includes("The AI has read it"), "a sample with its AI result"),
      "the page says that the AI has read the contract",
    );
    await openNote(/^\d+Two different standards for consent/, "Two different standards for consent");
    check(noteText().includes("Marked by the AI:"), "a note says that the AI marked it");
    await openNote(/^\d+Drawdown due date may be counted in calendar days/, "The drawdown due date");
    check(
      noteText().includes("The AI quoted words that are not in the contract"),
      "quoted words that are not in the contract are named as such",
    );
    check(!inNote("Ask the fund") && !noteText().includes("Will be asked"), "it cannot be asked before a person has checked it");
    await click(inNote("I found it in the contract…"), "I found it in the contract…");
    await type(noteBox(), "Section 3.1, last sentence.");
    await click(inNote("It is a real problem"), "It is a real problem");
    check(
      noteText().includes("Will be asked") && noteText().includes("Found by UI Test: Section 3.1, last sentence."),
      "after a person has found it, it is asked, and the note says who found it and where",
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
      dom.window.location.hash = "";
      const r = createRoot(document.getElementById("root")!);
      await act(async () => {
        r.render(React.createElement(ReviewPage, { params: Promise.resolve({ id }) }));
      });
      await waitFor(() => problems() > 0, "a file read by the live AI");
      return { id, close: () => act(async () => r.unmount()) };
    };
    const line = () => document.querySelector(".ai-line")?.textContent ?? "";

    await behave({ delayMs: 3000, answer: "findings" });
    const first = await open("lanternfield-subscription-agreement.docx");
    const byRules = problems();
    check(line().includes("The AI is still reading this contract"), "the page says that the AI is still reading");
    check(byRules > 10 && text().includes("so far"), "what the rules marked is there already");
    check(await waitFor(() => line().includes("The AI has finished reading"), "the AI findings"), "the page says when the AI has finished");
    check(problems() === byRules + 3, "what the AI marked is added without a reload");
    check(/The AI has read it \(fake-\w+/.test(text()), "and it names the model that read it");
    await first.close();

    const again = await open("lanternfield-subscription-agreement.docx");
    check(
      problems() === byRules + 3 && text().includes("It had read the same text on"),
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
