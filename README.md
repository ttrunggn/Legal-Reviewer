# The Legal Reviewer

Finds the mistakes in a fund's subscription documents **before** they become an online form: what contradicts itself, what is missing,
what is unclear. The Legal team goes through one short list and decides what to ask. The fund answers on its own page and sends a
corrected contract, and the app checks that contract against the fund's answers. Then people read, sign, and the form can be built.

Live app: https://the-legal-reviewer.netlify.app (sample or public documents only: anyone with the link can open what is on it)

Built for the exercise of the "AI Digitization Operations Analyst" role at Anduin Transactions: a tool that finds the common problems in
these documents (typos, missing references, contradictions, unclear terms), so that they can be settled with the fund's external counsel.

- [docs/RESULTS.md](docs/RESULTS.md): what it finds, what it misses, and how that was measured
- [docs/CHECKS.md](docs/CHECKS.md): the 26 things to check, and every rule
- [docs/GOVERNANCE.md](docs/GOVERNANCE.md): what the app may do, what people decide, and where a contract's text goes
- [docs/CLOSED-LOOP-TEST.md](docs/CLOSED-LOOP-TEST.md): a guided tour of the whole path, step by step

## What it does, step by step

1. **Add a contract**, as a Word file or a PDF with text in it, or open one of the two made-up samples.
2. **The app reads its structure.** It splits the text into clauses and sections, and finds defined terms, references ("Section 4.2",
   "Annex B"), key facts (minimum commitment, fees, dates, governing law, notice periods) and form fields.
3. **It looks for problems, in two ways.**
   - _The rules_ (fixed, repeatable) answer at once: spelling, undefined and unused terms, broken references, missing annexes, numbering
     gaps, unfilled blanks, words against figures, key facts that disagree, missing parts of the package, eligibility standards, outdated
     legal limits, and an **investor path simulation**: each type of investor follows the questionnaire's own instructions, and the app
     reports the ones who are sent to the wrong part.
   - _The AI_ reads the contract for its meaning. It works by a method and 18 written review guides, one for each item that no rule covers
     whole. It must quote the contract exactly, and code looks every quote up in the text. A problem with quoted words that are not in the
     contract stays marked, and cannot go to the fund before a person has checked it. The AI's problems join the list a few minutes later.
     While it is still reading, failed, or was not allowed to run, the page says so and the contract cannot be called ready: "not read"
     never looks like "nothing found".
4. **The Legal team decides once.** A contract opens on its problems, shown in two ways that share every decision:
   - _Full contract:_ the whole text, with the exact words of each problem marked and a note beside them, like comments in a word processor.
     A problem in two places has a note at each, and one press goes from one to the other. What is missing has a line at the place where it
     belongs. A switch adds **what the AI finds fine**: the words it relied on, what it held against what, and what it took for granted.
   - _Only the problems:_ one list, what must be settled before the form first. Each has the words quoted from the contract, why they are
     wrong, and the question for the fund, already written.

   A person asks each question, changes it, or closes it with a reason. Small things are put together by kind, and one decision covers a
   kind. One button approves all the questions and gives one link for the fund. The app sends no email: a person passes the link on.

5. **The fund answers on its own page.** It sees only the questions and the quoted words. Where the contract gives two values, it says which
   one is right; the app never picks one. Then it sends the corrected contract on the same page.
6. **The app checks the new file against the answers.** An item closes by itself when the new file says what the fund answered, or when the
   fund said that no change is needed. It goes back to the Legal team when the problem is still there, when the file says something else
   than the answer, or when it takes reading for meaning.
7. **People read and sign.** One list holds the sections of the contract, each with what is left to do in it. Every paragraph belongs to one
   section, so nothing is skipped. The last row is the whole contract: the 26 things that have to be right, each with one honest status. When
   a corrected file arrives, a signature stays only if nothing the section says or depends on has changed; otherwise the section shows just
   the changed and affected sentences.
8. **The online form can be built** when every section and the whole contract are signed, nothing blocking is open, every other problem that
   matters is answered or goes ahead with a written condition, and what the fund promised to correct has been checked in the corrected file.
   The page lists what is missing. Every decision and signature is in the contract's history, with a name and a time.

The app never changes the fund's file, never gives a legal conclusion, and never sends anything. What a fund answered before is shown when a
later version of the same contract raises the same problem, as a suggestion only.

## Pages

| Page                                 | What it is for                                                                                                                                                                                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contracts                            | The contracts in the app, by who has to act next, and an example step by step                                                                                                                                   |
| Add a contract                       | A file of your own, or a sample                                                                                                                                                                                 |
| A contract                           | Where it is on its way to the form, its problems in the full contract or as a list, and the one thing to do now. Behind it: details and filters, read and sign, questions for the fund, investor paths, history |
| The fund's page (opened by its link) | The questions, a place to answer, and a place to send the corrected contract. No menu and no way into the app                                                                                                   |

## Run it on your computer

Needs Node.js 20 or later.

```
npm install
npm run dev
```

Open http://localhost:3000, type your name at the top, and add a contract. With no settings at all the rules work, the samples open with their
AI results, and contracts are saved in a `.data/` folder.

**The AI results of the samples were prepared beforehand by an AI reading and saved in `samples/demo/ai-findings.json`.** They are a
selection: the same file added by hand is read by the live model and can show more or other problems. One of them quotes words that are not in
the contract, on purpose, to show how the app holds such a problem back.

## Settings (environment variables)

See `.env.example`. All are optional.

| Variable                                    | What it does                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`                            | Switches on the live AI, with OpenAI, for the files people add                                                                            |
| `OPENAI_MODEL`                              | Another OpenAI model than `gpt-6.2-sol`                                                                                                   |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`      | The same with Claude (default model `claude-opus-5-5`)                                                                                    |
| `AI_PROVIDER`                               | Only needed with both keys: `openai` (default) or `anthropic`                                                                             |
| `AI_DAILY_RUNS`                             | How many AI readings the whole app may start in a day, counted from 00:00 UTC (default 3; 0 switches them off)                            |
| `AI_MAX_CHARS`                              | The longest contract the AI reads, in characters (default 250000, about 100 pages). A longer one is not read at all, and the page says so |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Saving contracts in Supabase instead of local files                                                                                       |

### Turning on the live AI

1. Create an API key with OpenAI and put a hard limit on the key itself: on the **API keys** page, edit the key, and under **Monthly spend
   limit** click **Set hard limit**. A spend alert only sends a message; requests go on. OpenAI says that spending can end slightly above a
   hard limit, because it takes a moment to work.
2. Add it as `OPENAI_API_KEY` to the host's environment variables, and deploy. Never put a key in the code.
3. Add a file. The AI is on for it unless the person who adds it leaves it out, and the screen says that the text is sent to OpenAI.

**After the first live reading, look at this,** since no model has yet been called through the app's own connection: the page updates by itself
when the AI has finished; **About this contract** names the model; **History** has the line "Read the contract" with the tokens used; the
problems it added have quotes marked in the text; the switch for what the AI finds fine shows its evidence; **Add a contract** counts one
reading less. Then compare the tokens with the provider's usage page. If the reading failed, a red line says why in plain words, and the
provider's full message is in the log of the function `ai-reading-background`.

What keeps the cost in hand, since anyone with the link can add a file:

- **A daily limit** of 3 readings (`AI_DAILY_RUNS`), counted in the database over all visitors. A reading that fails counts too. When the
  limit is reached the rules still run, and the page says that the AI has not read the contract.
- **No second payment for the same text.** A finished reading is used again when the same text comes back. Changing the model or the
  instructions starts afresh.
- **A size limit** (`AI_MAX_CHARS`), and an answer of at most 64,000 tokens, the model's own reasoning included.

At the prices of December 2026 one contract of about 30 pages is estimated at US$0.45 to 0.70 with `gpt-6.2-sol`, and three readings of the
longest kind, a full day, at about US$2.40, from the length of real answers; it has not been measured through the API. When a long answer
reaches the limit of tokens or 13 minutes, the app keeps the whole list of problems if it had arrived, and says that the evidence is not complete; otherwise the
contract stays marked as not read.

A reading can take minutes. On Netlify a web request is stopped after 60 seconds, so the reading runs in
`netlify/functions/ai-reading-background.mts`, which may take up to 15 minutes. On Vercel it runs after the answer is sent, within the route's
300 seconds; on an ordinary server there is no limit. Netlify fills in AI keys of its own when a site has none and pays for them from the
hosting credits; the app ignores those.

To measure a model on a document that should not go on the public site: `npm run read -- contract.pdf`.

### Running it inside your own network

The public site is a demo for sample documents. For client documents the app has to run where they may be:

1. Install and build it on your own server (`npm ci`, `NEXT_TELEMETRY_DISABLED=1 npm run build`, `npm start`).
   Only these first two steps need the internet.
2. Leave the Supabase variables empty: reviews are then saved as files in `.data/` on that server.
3. For the AI, point `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL` to a model server of your own that speaks
   the same API (streamed answers with a JSON schema), and put any text in the key if that server needs none.
   Without this, set no key; the rules need no outside service.
4. Block the server's outgoing connections, so that a mistake in the code cannot send anything out either.

Tested on Dec 23, 2026 with every outgoing connection blocked: the whole click-through test and an uploaded
contract worked, and the server tried to reach no address except, with the AI on, the model's own. The fonts
come from the app, so the browser contacts no other site. The model in that test was a stand-in; **no in-house
model has been tested yet**, and one should pass the answer keys before it is used.

Still missing for client documents: sign-in, access rights for each document, a record of who opened which
file, deletion dates, and a store made for more than one server.

### Setting up Supabase

1. Create a project at supabase.com.
2. In the project, open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it.
   This creates two tables: `reviews` and `audit_events`. The audit table is append-only (a database
   trigger blocks edits and deletes), and Row Level Security is on so the public key cannot read either.
3. In **Project Settings > API**, copy the project URL and the `service_role` key into
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The service key is used on the server only.

### Deploying to Netlify or Vercel

1. Import the GitHub repository (framework: Next.js, no other build settings needed).
2. Add the environment variables above in the site's settings.
3. Deploy. Without Supabase, a deployed app keeps reviews only in temporary storage, and the app shows a
   warning; with Supabase they are kept.

## How the code is organised

```
src/core/                 the engine: plain TypeScript, no web framework, no network, no storage
  parse/                  file -> paragraphs -> document model (sections, terms, references, facts, form fields)
  checks/                 engine, registry, shared helpers, AI instructions and safeguards (ai-layer.ts)
  checks/packs/core/      checks that run on every contract
  checks/packs/subscription/  subscription pack, including the investor path simulation
  review/                 workflow rules (statuses, readiness gate, fund checklists, audit), state of the AI
                          reading (ai-reading.ts), next step and
                          wording shared by the screens (present.ts), export, data migration
  signoff/                the 26 items (items.ts), the sections people sign (sections.ts), item status and
                          the gate (state.ts), signatures on the next version (carry.ts)
  learning/               closed loop: precedents from fund answers, fund-answer eval
  eval/                   scoring against answer keys
  index.ts                the engine's public API
src/server/               Node-only adapters
  ai/                     AI providers (OpenAI, Anthropic Claude) and the saved results of the samples (saved.ts)
  store/                  Supabase store and local file store behind one interface
  reading.ts              the AI reading with a live model: limits, background job, reuse
  analyze.ts, new-review.ts, fund.ts, eval/, demo.ts, samples.ts
netlify/functions/        the background job on Netlify
app/                      Next.js pages and API routes (the web interface)
tests/                    Vitest tests (npm test)
samples/                  invented sample documents, their sources, answer keys and demo fund answers
skills/                   the review guides the AI works by
supabase/                 database schema
docs/                     results, checks, governance, evaluation log and the guided tour
```

Teaching the AI: the folder `skills/fund-document-review` holds the method (`SKILL.md`) and one guide
for each checklist item that no rule covers whole. Edit a guide in any text editor and run `npm run guides`;
the text then goes into the instructions of whichever model is chosen. The folder
has the layout of a Claude skill, so it can also be used on its own.

Adding a contract type: see `src/core/checks/packs/README.md`. Adding an AI provider: implement
`AiProvider` in `src/server/ai/` and list it in `src/server/ai/index.ts`.

## Development

```
npm run check         # type check, lint, formatting and tests (the same as CI)
npm test              # Vitest tests
npm run build         # production build
npm run test:ui       # click-through test in a simulated browser (needs `npm start -- -p 3123` running)
npm run eval          # scores the rules on the samples (add -- --pdf, or -- --ai with a key)
npm run golden        # scores a file of cases: the rules, or with --ai 3 the whole app, three times (see scripts/golden.ts)
npm run read          # one document read by the rules and the live model, outside the app
npm run fund-answers  # what the funds answered: how often they confirmed each check, and today's checks run again on it
npm run guides        # after editing a review guide (dev, build and test do it by themselves)
npm run checks-doc    # after changing a rule or the list of items: writes docs/CHECKS.md
```

Every push runs `.github/workflows/ci.yml` (type check, lint, formatting, tests, build). Saved contracts carry a `schemaVersion`; when their
shape changes, add an upgrade step in `src/core/review/migrate.ts`.

## Where this fits in the subscription workflow

This section shows how the tool fits the operating flow as I understand it from public material; it is
context, not a feature promise.

1. **Fund sends its subscription documents** (subscription agreement, investor questionnaire, AML/KYC
   requirements, tax forms). **This tool works here:** it reviews the package and turns what is missing or
   unclear into a concrete list that a person sends back to the fund before any digitization starts.
2. **The documents are digitized** into an online subscription form: questions, branching by investor type,
   required fields, signature blocks. The document model this tool builds (clauses, defined terms, key facts,
   check boxes, blanks, questionnaire routing) is the same information that step needs, which is why a clean
   review first saves rework later.
3. **Investors fill in and sign the form, and the fund reviews and accepts the subscriptions.** Out of scope.

## What is not in this repository

The code is all here: the rules, the review guides, the prompts, the tests and the two sample documents with their
answer keys. Held back is the test set of 122 cases with its answers. A test set that anybody can read, a model
included, stops being a test. `npm run golden` runs on any file of cases in the format described in
`scripts/golden.ts`. The real contracts used in the trials are public filings; their text is not copied here.

## Limits of this version

[docs/RESULTS.md](docs/RESULTS.md) has the measured results. The limits that matter most:

- **One AI reading misses problems.** On a real contract with 24 planted problems, each of six readings still missed one with the rules added,
  five times a blocking one. Three readings with the rules found all 24.
- **The rules raise false alarms on real contracts.** Before anything was planted in it, the same contract got 47 problems from the rules, of
  which 2 were worth sending.
- **No live model has been measured** through the app's own connection. Claude sessions stood in for it.
- **No lawyer** has checked the list, the guides or the answer keys.
- **No sign-in**, no access rights, no record of who opened a file. The public link is for samples and public documents only.
- Scanned PDFs are not read (no OCR). Clause numbers that Word adds by itself are not visible to the reader, so they need to be typed.
- Contracts are not compared with each other (subscription agreement against LPA or side letter).
- The sample documents are made up. No real fund text is used in them.
