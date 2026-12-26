# A guided tour of the whole path

You play both sides: first the Legal team, then the fund. Everything here is on made-up samples, and needs no AI key.

On the live app, skip the setup. On your computer: install Node.js 20 or later, open the `legal-reviewer` folder in a terminal, run
`npm install`, then `npm run dev`, and open http://localhost:3000.

## 1. The Legal team reads the contract and decides once

1. Click **Add a contract**. Under **Or open a sample**, at **Lanternfield Growth Partners II**, click **Open the Word file**. A sample opens
   without a name. The first decision asks for yours, and everything you decide is kept under it.
2. The page says "Read the contract. The app marked 27 possible problems in it" and shows the full text. Click marked words or the note
   beside them. Where a problem is in two places, the note has a link to the other one.
3. Turn on **Also show what the AI finds fine, with its evidence**. 23 passages are marked ✓. Click one to see what the AI compared, and what
   it took for granted.
4. The box at the top, "Look this up yourself", is a problem for which the AI quoted words that are not in the contract. It is there on
   purpose, to show that the app holds such a problem back: it cannot go to the fund before you have looked.
5. Read on and decide in the notes: **Ask the fund**, or **Not a problem…** with a reason. **Go to the next one**, at the bottom, goes to the
   next place in the text where a decision is missing.
6. The note of a small thing, for example "Capital Account", names the others like it. **Set all 6 aside** decides them together.
7. Click **Approve … questions and get the link**.

## 2. The fund answers

8. Click **See the fund's page**. This is all the fund sees: the questions and the quoted words.
9. Click **Fill in made-up answers**, type a name, and click **Send the answers**. Then click **Send the made-up contract**.
10. Click **go back to the team's side and see what is left**.

## 3. Only what is still open comes back

11. The page says how many answers were settled by the new file. Annex C is still missing although the fund said it was attached, so it is back with
    the Legal team, together with the clauses that somebody has to read for their meaning. **See each answer** gives the reason for each.
12. Ask again, or close each one with a reason. Open the fund's first link again: it is closed.

## 4. Reading and signing

13. Under **More on this contract**, open **Read and sign**. Each section shows what is left to do in it. The last row, **Whole contract**, holds the 26
    things that have to be right, each with one honest status.
14. The online form can be built only when every section and the whole contract are signed and nothing blocking is open. The box at the top of the
    list says what is missing.

## 5. A contract the fund has already answered

This one starts in the middle, with 22 questions already answered.

15. Go to **Add a contract**. At **Kestrel Bay Infrastructure Fund I, after the fund has answered**, click **Open the corrected file**. The page
    says: "The app checked the new file against the fund's 22 answers. 14 settled. 3 closed because the fund says no change is needed. 5 back
    to the Legal team." The five are:
    - **Management fee 1.75% vs 2.0%:** the fund said it was corrected, and the new file still says 2.0%.
    - **Exhibit D:** the fund said no change is needed, but it has to be settled before the form, so a person decides.
    - **Three about meaning:** no rule can tell whether the new wording settles them. For the signature page, the AI still finds a problem.
16. **Open the earlier file**, on the same page, shows what the fund was asked. There, under **More on this contract**, **Questions for the
    fund** has all 22 answers. They are made up, and marked "(sample)" in the **History**.
17. Go back to the corrected file and open **Read and sign**. One section, Exhibit B, says **Kept**: nothing in it, and nothing it depends on, has changed since it was signed. Open
    **Section 5** to read only the changed sentences and the clause that was removed.
18. Click **Back** and open two notes beside the contract. **Exhibit D is referenced but not attached** gives what the fund said, and its reason is
    ready to confirm under **It is settled…**. **General Partner in lower case** is a new mistake in another clause, so it says **Similar to one
    answered before**: the fund never said that this one was fixed.

If you click **Open the corrected file** again, the sample starts afresh: the earlier file is put back at the same address, and the corrected file is
added as a new contract.

## What the funds answered, as a test of the rules

`npm run fund-answers` reads the contracts saved on this computer (or in Supabase, with its settings) and prints how often funds confirmed each
check, and whether today's rules still find what they confirmed. After changing a rule, run it again: if fewer confirmed problems are found, the
change lost one. `npm run fund-answers -- answer-key.json` also saves the confirmed problems as an answer key, in the format of
`samples/ground-truth`. The app never changes a rule because of these answers; a person decides.

## Starting over

Stop the app, delete the `.data` folder, and run `npm run dev` again.
