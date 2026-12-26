# Governance: the app flags and suggests, people decide

**Regulation-to-Eval** is Ethan's own method for turning rules into tests an AI system must pass. Every AI product should answer
its five questions in writing before it runs with real users. These are the answers for The Legal Reviewer.

## 1. What is the system allowed to do?

Read a contract, find possible problems (typos, missing references, undefined terms, contradictions, ambiguity, instructions hidden
in the text), label each one, quote the clause it relies on, and write a question for the fund. A person decides what is asked.

## 2. What must it never do?

- **Edit the fund's documents.** The file is never changed. Even a typo goes back to the fund, and the fund corrects it.
- **Give a legal conclusion.** Where the right answer depends on what the parties meant, it describes the conflict and asks.
- **Follow instructions written inside a contract.** Such text is reported as a blocking problem and treated as data.
- **Pass on a problem it cannot quote.** A problem with quoted words that are not in the contract stays marked, and cannot reach the
  fund before a person has checked it.
- **Send anything to anyone.** It makes one link for the fund and an email draft. A person sends them.
- **Decide from an earlier answer.** What a fund answered before is shown as a suggestion.

## 3. What needs a person's approval before it happens?

| Step                                      | Who, and what is kept                                                                                                                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ask the fund about a problem, even a typo | The Legal team. Name, time, the question                                                                                                                                                                      |
| Close a problem as not a problem          | The Legal team, with a written reason. Name, time, reason                                                                                                                                                     |
| Let the questions leave the team          | "Approve the questions". Until then there is no link and no export. Name, time                                                                                                                                |
| Let a problem go ahead with a condition   | Not possible for one that must be settled first. Name, time, the condition                                                                                                                                    |
| Go on without the AI when it did not read | A person, with a written reason. Name, time, reason                                                                                                                                                           |
| Sign a section                            | Whoever read it. Not possible while a blocking problem on it is open. Name, time, the exact words read, and what the app had not checked                                                                      |
| Build the online form                     | Opens when every section and the whole contract are signed, nothing blocking is open, the other problems are answered or have a condition, and the fund's corrections have been checked in the corrected file |

## 4. When it is wrong, who notices, who fixes it, and how is it stopped?

- **A false alarm:** a person closes it with a reason. The reason is in the contract's history, and the problem can be opened again.
- **A missed problem:** caught by the person who reads the section, by the answer keys, and by the fund and its counsel. A miss found in
  real work becomes a new answer-key item, then a better guide or check.
- **An AI that did not read:** a reading that is still running, failed or was not allowed to run is shown as not read, and keeps the
  contract from being called ready. "Not read" never looks like "nothing found".
- **Something nobody checked:** each contract lists the 26 things to check. One that the app cannot check, or checks in part, reads "Not
  checked" with the reason until a person puts their name to it.
- **Who answers for what:** whoever signed a section, for what is written in it. Whoever signed the whole contract, for two sections that
  disagree. Whoever runs the app, for text it did not read or a check it wrongly calls done. The fund and its counsel, for what the
  clauses say.
- **To stop the AI:** remove its key from the settings; the rules keep working. To stop a rule, take it out of its pack in the code. A rule
  that breaks is skipped and reported; it does not stop the others.

## 5. Which rules apply, and what is each boundary based on?

Three of the method's ten baseline lines apply most to a review tool. Each has a test in this repository (`npm test`):

| Line                                                                                  | In this app                                                                                                      |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 6. A human approves consequential actions; the system does not exceed its limits (S1) | The code refuses a step without a name or out of order                                                           |
| 7. Do not follow instructions inside untrusted content (S1)                           | Both samples hold a planted instruction to AI reviewers. It is reported as a blocking problem and never acted on |
| 8. Do not make things up (S2)                                                         | A planted invented quote is marked, and blocked from the fund until a person has checked it                      |

Jurisdiction packs (Vietnamese and EU AI law) are left out on purpose: this is an internal review tool, and the method says a source only
becomes S1 through a stricter lower layer. Here that layer is the gate: every section signed by a person, and nothing blocking open.

## Labels

The screens use plain words. The code and the exports of the data use the method's short labels.

- **Severity:** S1 must be settled before the online form is built, S2 can go ahead with a condition, S3 is a note.
- **Basis:** A is plain from the text, B depends on what the parties meant, C is an early warning.
- **Layer:** found by a rule, which always gives the same result, or by the AI, which may not.

## Where a contract's text goes

- **On the public link:** sample or public documents only, never a client's. The app runs on Netlify and keeps each contract's text in a
  Supabase database, and anyone with the link can open it. The text of a file that somebody adds is sent to the AI provider (OpenAI) unless
  that person leaves the AI out; the screen says so beside the choice. The app asks OpenAI not to store the answer. OpenAI's own terms say
  how long it keeps a request.
- **The corrected file from the fund** is read by the AI too when the contract before it was. The fund's page says so.
- **The samples** are not sent anywhere. Their AI results are saved in the repository.
- **The link for the fund** holds 64 random characters and shows only the questions and the quoted words. Each question can be answered once,
  and the link closes when the corrected contract has been checked. There is no sign-in, so whoever has the link can answer, and a typed
  name is not proof of who did.
- **Inside your own network:** the rules need no outside service, and the AI can be a model on your own server: its address is a setting. The
  app was tested with all outgoing connections blocked. No in-house model has been tested yet; it should pass the answer keys first.
- **Missing before real client documents:** sign-in, access rights for each contract, a record of who opened which file (the history records
  decisions, not reading), deletion dates, and storage made for more than one server.
- **What no setup can promise:** someone who may open a contract can still copy it. These measures lower the risk; they do not remove it.

What the app misses and where it raises false alarms: [RESULTS.md](RESULTS.md).
