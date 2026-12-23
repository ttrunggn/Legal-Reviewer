# The Legal Reviewer

A tool that reviews fund subscription documents **before** they are digitized, finds what is missing or
unclear, turns it into a checklist sent back to the fund (and its external legal counsel), and tracks
each item until the fund has answered it.

Built for the Anduin Transactions "AI Digitization Operations Analyst" exercise:
_"Typos, missing references, contradictions, term ambiguities are some of the common problems that
need to be detected and confirmed with external legal counsel… Can you build a tool to handle this
review process?"_

Governance follows **Regulation-to-Eval**, Ethan's own method for turning rules into tests an AI system
must pass (five questions, baseline lines, A/B/C basis and S1/S2/S3 severity labels, and quality
measured against an answer key).

## What it does, step by step

1. **Upload** a PDF or Word file (or pick one of the two invented sample documents).
2. **Read the structure.** The app splits the text into clauses and sections, and finds defined terms,
   cross-references ("Section 4.2", "Annex B"), key facts (minimum commitment, fees, dates, governing law,
   notice periods) and form fields (check boxes, blanks). Every check runs on this model, never on raw text.
3. **Check, in two layers.**
   - _Rule checks_ (fixed, repeatable): spelling, undefined and unused terms, duplicate definitions,
     broken references, missing annexes, numbering gaps, placeholders, words vs figures, key facts that
     disagree across clauses, vague deadlines, and instructions hidden in the text. A **subscription
     pack** adds: package completeness (questionnaire, AML/KYC, tax forms, signature page), investor
     eligibility standards, AML/KYC coverage for every investor type offered, and an **investor path
     simulation**: each investor type (and each answer to the yes/no questions the routing depends on)
     follows the questionnaire's own instructions, and the app flags investors sent to a part written
     for another type, ineligible investors told to continue, and types given no instructions.
   - _AI layer_ (optional, OpenAI GPT): contradictions that need reading for meaning, questionnaire logic
     errors and ambiguous wording. Every AI finding must quote the document exactly. A finding whose quote
     cannot be found is kept but marked "needs human review"; it cannot go to the fund until a person has
     read the document and recorded where the problem is, or dismissed it.
4. **Decide on each finding.** The findings are a list on the left, grouped by what they mean for the
   document: _blocks digitization_ (severity S1), _can go ahead with a condition_ (S2), _notes only_ (S3).
   The chosen finding is in the middle, with the exact clause and what the fund would be asked. The
   document is on the right, scrolled to that clause. A person either adds the finding to the checklist for
   the fund or dismisses it with a reason; the next finding then opens by itself, and Undo takes the
   decision back. Each finding also says how it was found, its severity code and its basis (A literal,
   B needs interpretation, C early signal). Anduin never changes the fund's documents, so even a literal
   correction (a typo, a wrong reference) goes back to the fund.
5. **Send the checklist to the fund.** The checklist has three groups: _to add or complete_ (missing
   annexes, blanks, AML/KYC lists), _to clarify_ (contradictions, ambiguity; the fund may need its legal
   counsel) and _to correct_ (wording, references, terms), with S1 items first. A person approves it,
   downloads it as an email draft or a printable page, sends it, marks it as sent, then records the fund's
   answer for each item (resolved, or no change needed). A second round starts a new checklist.
6. **Know what is ready.** An item counts as done only when the fund has answered it (or a reviewer
   dismissed it). Each document is Blocked (an S1 is unresolved), Ready with conditions (an S2 is
   unresolved) or Ready to digitize, with a bar that fills as the blocking findings are cleared. When
   the fund has answered that something is resolved, the file already reviewed still holds the error, so
   it says "Waiting for the corrected file" until a newer version is reviewed. The
   Overview groups the documents by who has to act (you, or the fund) and gives each one its next step.
   Every decision is in the audit trail.

7. **Learn from the fund's answers (closed loop).** Every answer a fund gives is kept as a precedent.
   When a later document of the same fund (its revised booklet, for example) raises the same issue, the
   finding shows the earlier answer: "the fund said no change is needed" (the reviewer can reuse it as
   the dismissal reason) or "the fund said this was resolved, but it is still here". The same kind of
   error in a clause the fund was not asked about is only called similar. The app reads the
   fund's name from the document, and one fund's answers are never shown on another fund's document.
   Precedents are suggestions; they never change a status. The answers also form a golden set built from
   real decisions, and the **Learning from funds** page re-runs the current checks against it, so a
   change to a check can be tested against what funds actually confirmed. Step-by-step test guide:
   `docs/CLOSED-LOOP-TEST.md`.

## Pages

| Page                                                                     | What it is for                                                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Overview                                                                 | All documents, grouped by who has to act next, each with its next step                                               |
| New review                                                               | Upload a file, try a sample, or run the closed-loop demo in two steps                                                |
| Review: Findings / Checklist for the fund / Investor paths / Audit trail | Work through one document; the document, its defined terms and key facts are beside the findings                     |
| Learning from funds                                                      | Fund answers, confirmation rate per check, fund-answer eval, golden-set download                                     |
| Detection quality                                                        | The first blind run, then today's scores on the answer keys (recall, precision, threshold preserved, label accuracy) |
| Checks                                                                   | Every check, grouped into packs; open one to see what it does                                                        |
| Governance                                                               | The five Regulation-to-Eval questions answered for this tool, short answers first                                    |

The review page is built for a laptop. On a narrower window the finding and the document share one
column, and on a phone the list, the finding and the document show one at a time.

## Run it on your computer

Needs Node.js 20 or later.

```
npm install
npm run dev
```

Open http://localhost:3000, type your name in the Reviewer box at the top, and start a review.
With no settings at all, the rule checks work and reviews are saved in a `.data/` folder.

Other commands:

```
npm test        # tests, including the detection-quality floor on the dev sample
npm run build   # production build
```

## Settings (environment variables)

See `.env.example`. All are optional.

| Variable                                    | What it turns on                                                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `OPENAI_API_KEY`                            | The AI layer                                                                                                                                                             |
| `OPENAI_MODEL`                              | Which GPT model to use (default `gpt-6.2-sol`, about US$0.12 per 50-page review at December 2026 prices; `gpt-6.3-astra` is stronger and costs about four times as much) |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`      | The AI layer with Claude, when `AI_PROVIDER=anthropic` (default model `claude-opus-5-5`)                                                                                 |
| `AI_PROVIDER=file`, `AI_FINDINGS_FILE`      | The AI layer with no model and no key: findings written in advance are read from a file (default `samples/demo/ai-findings.json`). For demos; see below                  |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Saving reviews in Supabase instead of local files                                                                                                                        |

### Showing the AI layer without a key (`AI_PROVIDER=file`)

With `AI_PROVIDER=file` the AI layer reads findings from a JSON file instead of calling a model. The
default file, `samples/demo/ai-findings.json`, holds findings written in advance for the two sample
documents (keyed by file name; the Word and PDF copies share an entry). One finding on the Lanternfield
agreement is planted on purpose with a quote that is not in the document, to show the "needs human
review" safeguard. They go through exactly the
same safeguards as a model's answer: every quote is checked against the document, a finding whose
quote is not found is marked "needs human review", and findings the rules already made are merged.
The New review page, the review page, every AI finding, the audit trail and the Detection quality
page all say the findings came from a file, not a live model. Scores with this source are not a
measurement of any model.

### Setting up Supabase

1. Create a project at supabase.com.
2. In the project, open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it.
   This creates two tables: `reviews` and `audit_events`. The audit table is append-only (a database
   trigger blocks edits and deletes), and Row Level Security is on so the public key cannot read either.
3. In **Project Settings > API**, copy the project URL and the `service_role` key into
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The service key is used on the server only.

### Deploying to Vercel

1. Import the GitHub repository in Vercel (framework: Next.js, no other build settings needed).
2. Add the environment variables above in **Settings > Environment Variables**.
3. Deploy. Without Supabase, a deployed app keeps reviews only in temporary storage, and the app shows a
   warning; with Supabase they are kept.

## How the code is organised

```
src/core/                 the engine: plain TypeScript, no web framework, no network, no storage
  parse/                  file -> paragraphs -> document model (sections, terms, references, facts, form fields)
  checks/                 engine, registry, shared helpers, AI prompt and safeguards (ai-layer.ts)
  checks/packs/core/      checks that run on every contract
  checks/packs/subscription/  subscription pack, including the investor path simulation
  review/                 workflow rules (statuses, readiness gate, fund checklists, audit), next step and
                          wording shared by the screens (present.ts), export, data migration
  learning/               closed loop: precedents from fund answers, fund-answer eval
  eval/                   scoring against answer keys
  index.ts                the engine's public API
src/server/               Node-only adapters
  ai/                     AI providers (OpenAI default, Anthropic Claude, findings file), chosen with AI_PROVIDER
  store/                  Supabase store and local file store behind one interface
  analyze.ts, eval/, demo.ts, samples.ts
app/                      Next.js pages and API routes (the web interface)
tests/                    Vitest tests (npm test)
samples/                  invented sample documents, their sources, answer keys and demo fund answers
supabase/                 database schema
docs/                     evaluation log and the closed-loop test guide
```

Adding a contract type: see `src/core/checks/packs/README.md`. Adding an AI provider: implement
`AiProvider` in `src/server/ai/` and list it in `src/server/ai/index.ts`.

## Development

```
npm run check       # type check, lint, formatting and tests (the same as CI)
npm test            # Vitest tests
npm run test:coverage
npm run lint        # ESLint
npm run format      # Prettier
npm run eval        # detection quality on the samples (add -- --pdf or -- --ai)
npm run test:ui     # click-through test in a simulated browser (needs `npm start -- -p 3123` running)
```

Every push runs `.github/workflows/ci.yml` (type check, lint, formatting, tests, build). Saved reviews
carry a `schemaVersion`; when their shape changes, add an upgrade step in `src/core/review/migrate.ts`.

## Measured detection quality

Rule checks only (the AI layer has not been measured yet; it needs a key):

| Sample                               | Completeness | Correctness  |
| ------------------------------------ | ------------ | ------------ |
| Holdout, first blind run             | 14/18 (78%)  | 15/20 (75%)  |
| Holdout, current version (not blind) | 17/18 (94%)  | 18/18 (100%) |
| Dev (checks written against it)      | 23/24 (96%)  | 24/24 (100%) |

The blind first run is the honest estimate; later numbers improved after the documents had been seen.
An external benchmark (ContractScrub) could not be run from the build environment. See
`docs/EVALUATION-LOG.md`.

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

## Limits of this version

- No sign-in: the reviewer types a name, which is recorded but not verified.
- Scanned PDFs are not read (no OCR). Word automatic numbering is not visible to the reader, so clause
  numbers need to be typed in the text.
- The detection numbers come from two invented documents; they show how the checks behave, not a
  guarantee on real contracts.
- Cross-document checks (subscription agreement vs LPA or side letter) are not built yet; the pack
  design allows a side-letter pack to be added the same way.
- The sample documents are invented. No real fund text is used.
