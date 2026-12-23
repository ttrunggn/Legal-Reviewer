# Closed-loop test guide

Goal: see the fund's round 1 answers come back as suggestions in round 2, and run the evaluation set built from those same answers.

## Setup (once)

1. Install Node.js 20 or later.
2. Open the `legal-reviewer` folder in a terminal, run `npm install`, then `npm run dev`.
3. Open http://localhost:3000 in a browser.
4. Type your name in the **Reviewer** box at the top right. Every decision is recorded under this name.

## Round 1: the original document, already answered by the fund

5. Go to **New review**, scroll down to **Closed-loop demo** and click **Load demo round 1 (fund already answered)**.
6. The app opens the review of the Kestrel Bay booklet (original version). Open the **Checklist for the fund** tab: checklist C-1 has been sent, and all 18 items have an answer from the fund. These answers are invented for the demo and are marked "demo setup" in the **Audit trail** tab.
7. Note the three items the fund answered with **"No change needed"**: Key Person, Exhibit D, and "as soon as practicable". The fund answered **"Resolved"** to all the others. On the management fee, the fund said the fee is 1.75% and that Question 4 will be corrected.

## Round 2: the fund sends back a revised document

8. Go back to **New review** and, in step 2 of **Closed-loop demo** (**Kestrel Bay ... revised (round 2)**), click **Review Word copy**.
9. Above the list of findings, a blue line says "5 open findings look like items this fund has answered before". Click it to see only those.
10. Click a finding in the list to open it. In the list, each one carries a short mark: **Said resolved, still here** (red) or **Answered before** (blue). In the finding itself you will see:
    - **Management fee 1.75% vs 2.0%** with a **red** box: in round 1 the fund said this was fixed, but the revised document still says 2.0%. This is where the reviewer needs to go back to the fund.
    - **Key Person**, **Exhibit D** and **as soon as practicable** with a **blue** box: the fund said earlier that no change is needed. Click **Use this answer to dismiss…** and the app copies the earlier answer into the reason box. It only counts once you click **Dismiss with this reason** yourself. The app never decides for you.
    - **General Partner in lower case** in Section 4.4 (a newly introduced error): a **blue** box and the mark **Similar to one answered before**, because the fund resolved this kind of error in another clause last time. It never said this one was fixed.
    - The errors the fund really fixed (spelling, Investment Period, Section 7.6, the text aimed at automated tools, the question for ineligible investors, the AML list for trusts) **no longer appear**.

## The evaluation set built from the fund's answers

11. Open **Learning from funds** in the menu bar. It opens with the result: the fund confirmed 15 of the 18 findings it answered, and said 3 need no change.
12. **Fund-answer eval** re-runs the current checks on the documents funds have answered. Both counts are full today (15/15 confirmed problems still found, 3/3 false alarms still raised) because the checks have not changed. After changing a check, click **Re-run**. If the first count drops, the change lost a problem that a fund had confirmed. If the second count drops, there are fewer false alarms.
13. **How often funds confirmed each check** starts with the checks that raised something the fund accepts as written. For example, "Defined term never used" has a 0% confirmation rate, meaning the fund considers it normal. Click **12 checks confirmed every time** to see the others. The app never changes a check because of these answers; a person decides.
14. **Download as golden set (JSON)** downloads the answer key built from the fund's answers, in the same format as the sample answer keys in `samples/ground-truth`. **Fund answers**, at the bottom of the page, lists every answer.

## Loading demo round 1 again

If you click **Load demo round 1** again, the app replaces the earlier demo round 1 with a fresh one (same review, same link) instead of creating a second copy. The number of fund answers stays at 18, and nothing on the **Learning from funds** page is counted twice. The **Audit trail** tab keeps the earlier load, followed by a `demo-reloaded` line and the steps of the new load.

## Showing the AI layer without a key

1. Stop the app and start it again with `AI_PROVIDER=file npm run dev` (or put `AI_PROVIDER=file` in `.env.local`).
2. The **New review** page shows a box with a dashed border: "AI layer source: findings file, not a live model". **Also run the AI layer** can now be switched on.
3. Click **Review Word copy** on a sample document. The label at the top of the page says "AI layer (findings file, not a live model)" (click it for the details), the AI findings are marked "AI, from file" in the list and "AI layer (file, not a live model)" in the finding itself, and the audit trail also names the file as the source.
4. On the **Lanternfield** document, the finding "Drawdown due date may be counted in calendar days" is marked **Needs human review**: its quote is a paraphrase of Section 3.1 and does not appear in the document. This finding is planted on purpose to show the safeguard working. The app will not let it into the checklist for the fund until a person has read Section 3.1 and recorded where the problem is, or dismissed it.
5. These findings are written in advance in `samples/demo/ai-findings.json`. They still go through the real safeguards: each quote is compared with the document, a finding whose quote is not found is marked "needs human review", and findings the rules already made are merged. This is not a measurement of gpt-6.2-sol.

## Starting over

Stop the app, delete the `.data` folder, and run `npm run dev` again.
