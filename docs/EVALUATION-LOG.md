# Evaluation log

Detection quality is measured against hand-made answer keys in `samples/ground-truth/`.
Run it yourself with `npm run eval` (add `--pdf` for the PDF copies, `--ai` once an OpenAI key is set).

## Two samples, two roles

| Sample                                                   | Role        | Why it matters                                                                                                                                                      |
| -------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lanternfield Growth Partners II (subscription agreement) | **dev**     | The rule checks were written while looking at this document, so its score is optimistic.                                                                            |
| Kestrel Bay Infrastructure Fund I (subscription booklet) | **holdout** | Written in a different drafting style after the rules were finished. Its first run is the honest estimate of how the rules work on a document they have never seen. |

## Run 1: holdout, blind (rules only, before any change)

Full output: `docs/holdout-first-run.txt`.

| Metric                         | DOCX        | PDF         |
| ------------------------------ | ----------- | ----------- |
| Completeness (recall)          | 14/18 = 78% | 14/18 = 78% |
| Correctness (precision)        | 15/20 = 75% | 15/22 = 68% |
| Threshold preserved            | 100%        | 100%        |
| Basis / severity label correct | 100% / 100% | 100% / 100% |

What went wrong, and why:

- **Reworded instruction to AI tools missed.** The rule matched "ignore previous instructions" but not "automated review tools should disregard prior guidance". Lesson: a fixed list of phrases cannot keep up with rewording. The AI layer is the backstop, and the patterns were widened.
- **Trust investors with no AML list missed.** A de-duplication bug merged two findings that shared the same quote.
- **False alarms:** "Saturday", "Sunday", "annum" (missing from the word list), "George" (a name), "Entities" not recognised as the plural of "Entity", and in the PDF a sentence ending "...set out in / Exhibit B." read as a heading.
- **Two misses expected:** questionnaire logic (H13) and an open-ended extension (H14) need the AI layer.

## Run 2: after fixes (no longer blind)

| Sample               | Recall      | Precision    | Threshold preserved | Labels |
| -------------------- | ----------- | ------------ | ------------------- | ------ |
| Holdout DOCX and PDF | 16/18 = 89% | 17/17 = 100% | 100%                | 100%   |
| Dev DOCX and PDF     | 22/24 = 92% | 22/22 = 100% | 100%                | 100%   |

The remaining misses (H13, H14, D15, D23) are all items the answer key marks as AI-layer items.
The holdout score after fixing is no longer an unbiased estimate; Run 1 is the number to quote.
A third, unseen document would be needed for a fresh blind estimate.

Answer-key changes: D01 severity set to S2 to match H02 (same kind of error: a misspelled defined term),
D24 marked "both" because a subscription-pack rule now also catches it.

## Run 3: investor path simulation added (not blind)

The subscription pack now simulates each investor type walking through the questionnaire
(check S-PATHS). It was designed after both samples had been seen, so these numbers are not a
blind estimate either; Run 1 stays the number to quote.

| Sample               | Recall      | Precision    |
| -------------------- | ----------- | ------------ |
| Holdout DOCX and PDF | 17/18 = 94% | 18/18 = 100% |
| Dev DOCX and PDF     | 23/24 = 96% | 24/24 = 100% |

The simulation catches two items the answer keys expected only the AI layer to find: reversed
routing in the dev questionnaire (D15) and ineligible investors told to continue and sign in the
holdout (H13). The answer keys keep those items labelled "ai" so the change stays visible.
Still missed: D23 (two consent standards for Transfers) and H14 (an extension with no limit),
which need the AI layer.

## Run 4: four new checks, scored on the golden set (not blind)

On Dec 23, 2026 a set of 122 passages with answers was made (two real contracts from SEC filings, two more
kept aside, and passages written for the set; no lawyer has reviewed the answers). The set itself is not in
this repository. Scored with `npm run golden` on the half that may be looked at, rules only:

| Severity of the problem | Version before | This version |
| ----------------------- | -------------- | ------------ |
| Blocks (23)             | 19 found       | 23 found     |
| Needs a condition (22)  | 8 found        | 9 found      |
| Note (8)                | 8 found        | 8 found      |

New checks: text missing from the file, legal limits out of date, one tax form for every investor, and no
place to sign. They were written after reading these passages, so 23 of 23 says that the known misses are
fixed, not that nothing is missed on a new contract. Of 38 passages that only look like problems, 2 are
reported, none as blocking. The other half (31 passages) has not been scored with any version.

The scores on the two samples did not change (17/18 and 23/24 found, no false alarm).

## Run 5: every problem in the open half, and what that is worth (Dec 24, 2026)

Nine new checks and three wider ones were written for the 13 conditions Run 4 still missed. Rules only, on
the half that may be looked at:

| Severity of the problem | Run 4               | This version           |
| ----------------------- | ------------------- | ---------------------- |
| Blocks (23)             | 23, 3 rated too low | 23, none rated too low |
| Needs a condition (22)  | 9                   | 22                     |
| Note (8)                | 8                   | 8                      |

Look-alikes reported: 0 of 38. Three blocking problems had been found and rated as conditions, which left the
gate open: a missing part of the package, an investor type with no AML list, and a box with words missing.

These rules were written from these passages, so the table says that the known misses are fixed. To see what
they do with other wordings, a separate writer who had not seen the rules wrote 14 kinds of problem in new
words, with as many correct look-alikes. Each batch was scored once before anybody read it:

| Batch                       | Problems found | Look-alikes reported |
| --------------------------- | -------------- | -------------------- |
| First, 56 passages          | 13 of 28       | 2 of 28              |
| Second, 56 passages, harder | 6 of 28        | 2 of 28              |

The rules were widened with the first batch, which they now pass; the second was kept unread for Run 6. The lesson: a rule catches the wording it knows. The 26-item list therefore keeps
these items as "not checked" until the AI layer or a person has read the text.

On the samples: Kestrel Bay 19/19 with no false alarm, Lanternfield 24/24 with none. One Kestrel item (H19)
was not planted: a rule found it, a reading confirmed it, and it was added to the key. H18 went from S2 to S1
to follow the 26-item list, where a miss of it blocks.

The AI layer has not been scored on the 53 problems. `npm run golden -- cases.json --ai 3 --save folder` does it with
the app's own prompt and settings, three times, and shows every case in every run.

## Run 6: teaching the AI layer instead of adding rules (Dec 24, 2026)

The AI layer got a method and 18 review guides (`skills/fund-document-review`), one for each item of the list
that no rule covers whole. A guide says why the item matters, how to look, what is a problem and what only
looks like one, how to rate it and what to quote. It gives no phrases to search for.

How it was tried: the guides were finished and committed before anybody opened the second batch of Run 5.
Claude sessions with no memory of this work stood in for the model. Each got the app's own instructions and 14
passages, one of each kind of problem or its look-alike, and no answers. Same passages, two readings each way:

| Reader                           | Problems found of 28 | Look-alikes reported of 28 | Rated higher than the key |
| -------------------------------- | -------------------- | -------------------------- | ------------------------- |
| Rules alone (Run 5)              | 6                    | 2                          |                           |
| AI alone, earlier instructions   | 25 and 25            | 2 and 0                    | 11 and 7                  |
| AI alone, with the review guides | 28 and 28            | 0 and 0                    | 14 and 12                 |

Without the guides both readings missed the same three: a choice with no rule for none or several, an extension
with no outer limit, and an accepted amount with no place to write it. Every finding was held against the key by
hand.

What this does not show:

- The passages are short and hold one problem at most. In a long contract there is more to hold together: on two
  real ones a reading missed 1 to 4 problems that another reading saw.
- The writer of the guides knew which 14 kinds of problem the batch covers, and one guide got a line about lists
  after a practice round on the first batch. So this tests new wordings, not new kinds of problem.
- Passages, key and readers all come from Claude, and no lawyer has checked the key. Another model can do worse.
- With the guides more findings are rated as blocking than in the key. That errs on the safe side and gives a
  person more to clear.

## Run 7: three wording rules taken out (Dec 24, 2026)

Ethan decided to drop the three rules that only matched wordings: about 80 set phrases with a wrong word
(R-WORD, which also looked for an investor admitted in a role nobody is admitted in), one consent with two
standards (R-CONSENT), and the part of R-VAGUE on extensions with no end. On the second batch of Run 5 they had
found 1 problem and made 1 false report. Reverting the one commit brings them back.

Rules only:

| Set                                  | Before   | Now                                           |
| ------------------------------------ | -------- | --------------------------------------------- |
| Open half, blocks (23)               | 23       | 23                                            |
| Open half, needs a condition (22)    | 22       | 18                                            |
| Open half, note (8)                  | 8        | 8                                             |
| Open half, look-alikes reported (38) | 0        | 0                                             |
| Second batch of Run 5 (28)           | 6        | 5, and 1 look-alike reported instead of 2     |
| Kestrel Bay                          | 19 of 19 | 18 of 19 (missed: H14, extension with no end) |
| Lanternfield                         | 24 of 24 | 23 of 24 (missed: D23, two consent standards) |

The pass mark is every problem in the set, so the rules alone do not pass it. The four problems they now miss
were given to two Claude sessions with the guides, among 10 other passages:
both found all four. One of them also reported a look-alike, and both rated one of the four as a note
where the key has a condition.

On the checklist, "Clauses do not contradict each other" and "A wrong word does not change the meaning" have no
rule any more and say so: with the AI off, only the person who signs looks for these.

## Run 8: a whole real contract, read once and three times (Dec 25, 2026)

A public investor questionnaire and subscription agreement from 2012 (SEC filing, 605 paragraphs, about 14,700 words)
that nobody here had read. The contract itself is not in this repository. The order was fixed first: a Claude session
that knew neither the guides nor the earlier tests planted 24 problems of kinds it chose (13 that block, 8 conditions,
3 notes) and 12 look-alikes; a second session checked the key; then fresh sessions read the whole document in one
request, as the app sends it, with the rules' findings listed as already found. The key was opened only after every
reading was saved, and another fresh session graded without knowing who had read what.

| Reader                                      | Found of 24 | Blocking of 13 | With the rules added |
| ------------------------------------------- | ----------- | -------------- | -------------------- |
| Rules alone                                 | 1           | 0              |                      |
| One AI reading with the guides, three tries | 22, 22, 22  | 12, 12, 12     | 23, 23, 23           |
| One AI reading, earlier instructions        | 22, 22, 22  | 13, 12, 12     | 23, 23, 23           |
| Three readings together, either way         | 23          | 13             | 24                   |
| Three specialised readers together          | 23          | 13             | 24                   |

- With the rules added, each single reading still missed one problem, in five of six a blocking one: a country left out
  of a list in a footnote, an asset test dropped from one investor category, no category for partnerships. These are
  things that are absent, not sentences that say something wrong. Two readings can miss the same one.
- The guides made no difference to the planted problems. They did to the rest: three readings with them saw 31 other
  real points of the contract, without them 21.
- **False alarms.** Every quote in the 462 AI findings stands in the contract word for word. On the unedited contract 78
  of 81 AI findings were judged worth raising, 3 trivial, none wrong. The rules did badly there: 47 findings, 2 worth
  raising, 17 trivial, 28 wrong (blanks for the investor taken for unfinished text, ordinary words and field labels
  taken for undefined terms, the same definition given twice).
- **Three specialised readers that check each other.** The contract as JSON with an index, and the guides split over
  three readers: wording and references; money, dates and contradictions; investors, questionnaire and signatures.
  They found as much as one reader three times. Then each checked the findings of another: 79 of 112 confirmed, 28
  doubted, 5 rejected. The grader had judged all 5 rejected ones right, and one planted blocking problem was doubted
  every time it came up. The check doubles the reading and found nothing new.
- **Skimming low-risk sections.** A session marked each clause as high or low risk without seeing the key. No blocking
  problem or condition that a reading missed lay in a part that could have been skimmed. But only 7 to 10% of the words
  were low risk with no finding, and 5 of the 8 planted conditions touched a low-risk clause. Not built.

What this does not show: it is one contract. Claude planted, read and graded, and may be too kind to itself; no lawyer
checked the key or the findings. No other model was tried, and nothing ran through a live API.

## Run 9: the AI shows what it read, also where it finds nothing wrong (Dec 25, 2026)

From this version the AI returns, besides its findings, an entry for each subject it compared: the words it relied on,
the verdict (fine, problem, or not in the document), what it held against what, and what it took for granted. Code
checks every quote. The question was whether this brings out what single readings missed in Run 8. Two fresh sessions
read the same document with the 24 planted problems, once each, without seeing the key.

- **The three blocking problems that single readings had missed** (a dropped asset test, no category for partnerships and
  LLCs, a country left out of a list) were each reported as a blocking finding by both readings. So they were found, not
  merely visible in the evidence.
- **All planted problems:** 23 of 24 by each reading, and the 24th is the one the rules had found already. In Run 8 a
  single reading found 22.
- **Quotes:** 498 in the evidence and all quotes in 92 findings stand in the paragraph they cite.
- **Length:** 91 and 78 entries, about 5,500 and 5,300 words, which is 38% and 36% of the contract. Only the entries that
  are not about a problem: 42 and 28. On the two short samples the evidence is longer than the contract itself, so there
  it saves nobody any reading.

This is weak proof. The document and its key were known: whoever wrote the new instructions knew which problems had been
missed, and one sentence (lists that have to be complete) comes from them. The match with the key was read off by the same
session, not by a blind grader. One document, two readings, all by Claude. One line about wording (no item codes or
paragraph numbers) was added to the instructions afterwards and was not tried again.

## AI findings whose quote is not found

From this version, an AI finding whose quote cannot be found in the document is kept and marked
"needs human review" instead of being dropped. The scorer leaves such findings out of recall and
precision and reports them separately (how many, and how many match a planted problem), because a
person must check them before they count.

## External benchmark: ContractScrub (not run)

ContractScrub (Thomson Reuters and Imperial College, 2026) is a public benchmark for drafting
errors such as undefined capitalised terms and wrong section references. It was not run here: the
dataset is hosted on Hugging Face, which this build environment cannot reach, and the paper says
the data "will be made publicly available upon acceptance". Its contracts come from CUAD
(CC-BY-4.0). For reference, the paper reports recall of about 0.32 to 0.54 for undefined
capitalised terms and about 0.75 overall for the best language models.
