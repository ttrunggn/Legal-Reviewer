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
