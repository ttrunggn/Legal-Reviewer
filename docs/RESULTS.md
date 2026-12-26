# Measured results

What the app finds, what it misses, where it raises false alarms, and how that was measured. Every run, with its method,
is in [EVALUATION-LOG.md](EVALUATION-LOG.md).

**In all of these tests Claude sessions stood in for the app's AI model.** They got the app's own instructions. No model,
OpenAI's included, has been scored through the app's own connection.

## A real contract with 24 planted problems

| Who read it                     | Found    | Note                                                                       |
| ------------------------------- | -------- | -------------------------------------------------------------------------- |
| The rules alone                 | 1 of 24  | A form that is mentioned and not attached                                  |
| One AI reading                  | 22 of 24 | Each of six readings found 22, not always the same ones                    |
| One AI reading and the rules    | 23 of 24 | This is what the app does. Five of the six still missed a blocking problem |
| Three AI readings and the rules | 24 of 24 | The app reads a contract once, not three times                             |

So a person still reads and signs every section.

- **The contract:** a public investor questionnaire and subscription agreement from 2012, 605 paragraphs, about 14,700 words.
- **The answer key:** one Claude session planted 24 problems (13 that block, 8 conditions, 3 notes) and 12 passages that only
  look like problems. A second one checked the key. No lawyer has seen it.
- **The readings:** fresh sessions read the whole contract in one go, as the app sends it, without seeing the key. No reading
  reported a look-alike; the rules reported 2 of the 12.
- **The grading:** another session graded every problem without knowing who had reported it.
- **What it cannot show:** it is one contract. Another contract, or another AI model, can do worse.

## What it misses

- **The AI misses what is absent.** Typical misses: a country left out of a list in a footnote, and an asset test dropped from one
  investor category.
- **The rules miss new wordings.** On 28 short passages that said known problems in new words, all the rules together found 5.

## Where it raises false alarms

- **The rules, on a real contract.** Before anything was planted in it, the contract got 47 findings: 2 worth sending, 17 trivial
  and 28 wrong. Blanks meant for the investor were taken for unfinished text, and field labels for undefined terms.
- **The AI, on the same contract.** Two readings gave 81 findings: 78 worth raising, 3 trivial, none wrong. Over all readings, each
  of the 462 findings quoted the contract word for word. Claude graded Claude here, which may be too kind.

## Smaller tests

| Test                                               | Found                                     | Note                                                                                      |
| -------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------- |
| First blind run on an invented booklet, rules only | 14 of 18, and 15 of 20 reported were real | The honest estimate for the rules. Later scores came after seeing the answers             |
| The same booklet today, rules only                 | 18 of 19, and 19 of 19 reported were real | No longer blind                                                                           |
| The other sample, rules only                       | 23 of 24, and 24 of 24 reported were real | The rules were written against it                                                         |
| Open half of the test set, rules only              | 49 of 53, all 23 blocking ones among them | None of 38 look-alikes reported. The rules were written from these passages               |
| 28 new wordings, rules only                        | 5 of 28                                   | 1 of 28 look-alikes reported                                                              |
| The same 28, AI with the review guides             | 28 of 28 in two readings                  | No look-alike reported. Without the guides: 25 in both. The guides' writer knew the kinds |

The other half of the test set (122 cases in all) has never been scored, and is not in this repository, so that it stays a fair test.

## What has not been measured

- **A live AI model** through the app's own connection.
- **Time.** Nobody has timed a review with the app and one without it.
- **A lawyer's view.** The answer keys, the list of 26 items and the review guides were written without one.

## Before you rely on a result

- "No problem found" does not mean "no problems". That is why each section needs a person's signature.
- A scanned page is reported as a blocking problem, not read. Clause numbers that Word adds by itself are not seen, so they must
  be typed.
- One contract is read at a time. The app does not compare the subscription agreement with the partnership agreement or a side letter.
- Three U.S. amounts in the rules have a date on which they were last checked (`src/core/checks/packs/subscription/limits.ts`). The
  app does not learn about a change in the law by itself.
- There is no sign-in. A signature shows who says they read a section; it is not a legal signature.
