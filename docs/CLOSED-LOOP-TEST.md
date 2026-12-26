# A guided tour of the whole path

You play both sides: first the Legal team, then the fund. Everything here is on made-up samples, and needs no AI key.

On the live app, skip the setup. On your computer: install Node.js 20 or later, open the `legal-reviewer` folder in a terminal, run
`npm install`, then `npm run dev`, and open http://localhost:3000.

## 1. The Legal team goes through the list once

1. Click **Add a contract** and type your name at the top. Everything you decide is kept under this name.
2. Under **Or open a sample**, at **Lanternfield Growth Partners II**, click **Open the Word file**.
3. The page says "The app found 27 possible problems" and shows the **Full contract**. Click marked words or the note beside them. Where a
   problem is in two places, the note has a link to the other one.
4. Turn on **Also show what the AI finds fine, with its evidence**. 23 passages are marked ✓. Click one to see what the AI compared, and what
   it took for granted.
5. The box at the top, "Look this up yourself", is a problem for which the AI quoted words that are not in the contract. It is there on
   purpose, to show that the app holds such a problem back: it cannot go to the fund before you have looked.
6. Switch to **Only the problems**. It is the same list. Decide each problem under **Must be settled before the online form is built**: **Ask the
   fund**, or **Not a problem…** with a reason. Decide the small things by kind, for example **Set all 6 aside**.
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

15. Go to **Add a contract**. At **Kestrel Bay Infrastructure Fund I, after the fund has answered**, click **1. Open the first version, answered**.
    Under **More on this contract**, **Questions for the fund** shows all 22 answers. They are made up, and marked "(sample)" in the **History**.
16. Go back to **Add a contract** and click **2. Open the corrected version**. The page says: "The app checked the new file against the fund's 22
    answers. 14 settled. 3 closed because the fund says no change is needed. 5 back to the Legal team." The five are:
    - **Management fee 1.75% vs 2.0%:** the fund said it was corrected, and the new file still says 2.0%.
    - **Exhibit D:** the fund said no change is needed, but it has to be settled before the form, so a person decides.
    - **Three about meaning:** no rule can tell whether the new wording settles them. For the signature page, the AI still finds a problem.
17. Open **Read and sign**. One section, Exhibit B, says **Kept**: nothing in it, and nothing it depends on, has changed since it was signed. Open
    **Section 5** to read only the changed sentences and the clause that was removed.
18. Open **Details and filters**. The line "like ones this fund has answered before" shows only the problems for which there is an earlier
    answer. **General Partner in lower case** is a new mistake in another clause, so it says **Similar to one answered before**: the fund never
    said that this one was fixed.

If you click **1. Open the first version, answered** again, the app starts that contract afresh, at the same address. It does not add a copy.

## What the funds answered, as a test of the rules

`npm run fund-answers` reads the contracts saved on this computer (or in Supabase, with its settings) and prints how often funds confirmed each
check, and whether today's rules still find what they confirmed. After changing a rule, run it again: if fewer confirmed problems are found, the
change lost one. `npm run fund-answers -- answer-key.json` also saves the confirmed problems as an answer key, in the format of
`samples/ground-truth`. The app never changes a rule because of these answers; a person decides.

## Starting over

Stop the app, delete the `.data` folder, and run `npm run dev` again.
