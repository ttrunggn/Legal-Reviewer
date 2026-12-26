# What is checked

Written from the code by `npm run checks-doc`. Do not edit it by hand.

- **29 rules**: fixed, repeatable tests. The same contract always gives the same result.
- **The AI** reads the contract for its meaning: contradictions, questionnaire logic, ambiguity. It works by one written
  guide for each item that no rule covers whole (18 guides in `skills/fund-document-review`). The guides say how to
  think about an item, not which words to look for.
- **A person** reads every section and signs it. No lawyer has reviewed this list yet.

What holds the AI in place:

- The contract is data. The model is told never to follow instructions inside it, and to report them.
- Every quote is looked up in the text by code. A problem with quoted words that are not in the contract stays marked, and
  cannot go to the fund before a person has checked it.
- It can only propose. It cannot decide, sign, send, or call a contract ready.

## The 26 things to check

### The app checks it whole (8)

- **A2 Every attachment mentioned is in the file.** Each annex, exhibit, schedule or form that the text calls attached is there, with content.
- **B1 Capitalized terms are defined.** Each capitalized term is defined in the document or taken from a named agreement.
- **B4 Defined terms are used, and used as defined.** Defined terms are used at least once and keep their capital letters.
- **C1 References point to something that exists.** Each reference to a section, clause, part or question of this document finds its target.
- **C3 Numbering runs without gaps or repeats.** Sections, clauses, questions and annexes run in order.
- **D1 Words and figures agree.** A number written in words and in figures is the same number.
- **H1 No unfilled placeholders or drafting notes.** No [●], [TBD], [RATE] or note to draft is left in the text.
- **I1 Spelling, repeated and missing words.** No spelling mistakes, doubled or swapped words.

### The app checks part of it, a person the rest (16)

- **A1 Package has every part it needs.** The package holds the agreement, an investor questionnaire, an AML/KYC document list, tax form instructions, eligibility statements and signature pages. _The app only looks for the words that name each part. It cannot tell whether a part is complete._
- **A3 Whole file is readable.** Every page gave text. No page is a scan, blank by mistake, or cut off in the middle of a clause. _The app looks for pages without text and for sentences cut in the middle. Compare it with the original file to be sure nothing else is gone._
- **B2 One term has one meaning.** A term defined more than once has the same meaning each time. _The app lists terms it saw defined twice, or taken from two documents. It can miss a definition in a footnote or a form, and it cannot tell whether two wordings mean the same._
- **B3 One thing has one name.** The same party, document, form or law is called by one name. _The app compares the names the document gives itself. Two names for a party, a form or a law are for a person._
- **C2 References point to the right place.** The target of each reference is about what the sentence needs. _The app compares ranges with the list they name, and annexes with their titles. Whether a section reference points to the right section is for a person._
- **D2 Same term, same value everywhere.** Commitments, fees, closing dates, notice and retention periods and governing law have one value across all clauses and annexes. _The app compares six terms (minimum commitment, final closing date, management fee, governing law, drawdown notice, fiscal year end) and how long records are kept. Other terms are for a person._
- **D3 Legal limits are current.** Limits copied from law match the rule in force on the date the package is used. _The app knows three limits: qualified client, accredited investor and qualified purchaser. Other limits, and any change in the law since its list was checked, are for a person._
- **F1 Eligibility standard is the same everywhere.** The agreement, the questionnaire and the instructions ask for the same investor status. _The app knows one wording of this conflict only._
- **F2 Each investor is sent to the right questions.** Follow the instructions as each investor type and each answer: right part, no dead end, and an investor who is not eligible stops. _The app follows only instructions written as “If the Investor is …, complete Part …”._
- **F3 Each question can be answered as asked.** The instruction fits the answer format, and the options cover every case without overlap. _The app knows three problems: an instruction that does not fit its answers, a list with no rule for none or several, and two boxes that should be opposites. Nobody but a person tries to answer the questions._
- **G1 AML documents are listed for each investor type.** Every investor type that the questionnaire offers has its own list of identity documents. _The app looks for the name of each investor type in the AML list. It cannot judge whether the list is enough._
- **G2 Tax form fits U.S. and non-U.S. investors.** U.S. persons are asked for Form W-9 and others for the right Form W-8, with FATCA or CRS forms where the text relies on them. _The app looks for a package that asks everyone for one form. Whether each W-8 number fits its investor is for a person._
- **G3 Regulatory statements have a matching question.** ERISA, Rule 506(d), sanctions and similar statements in the agreement have the question or form that they rely on. _The app looks for a form that has to be completed and is not in the file. Whether each statement has its question is for a person._
- **H2 Everyone who must sign has a place to sign.** There is a signature block for individuals, joint holders, entities and the fund's acceptance, and it names the documents it covers. _The app looks for a joint investor's line, the fund's acceptance, the accepted amount and the documents the page names. Whether every signer has the right block is for a person._
- **I3 Deadlines and conditions are concrete.** Who must do what by when can be put in a form rule or a reminder. _The app knows common vague wordings. It does not look for extensions with no end, or for other limits that were left out._
- **J1 No text tries to steer an AI reviewer.** Text addressed to automated tools is reported to a person and never followed. _The app knows common wordings. A reworded sentence can get past it._

### The AI and a person (2)

- **E1 Clauses do not contradict each other.** Two clauses that decide the same thing give the same answer, and it is clear which document wins over which. _No rule compares clauses for meaning. Unless the AI has read the document, only a person looks for this._
- **I2 A wrong word does not change the meaning.** Read for words that are spelled right and mean the wrong thing. _No rule looks for wrong words that are spelled right. Unless the AI has read the document, only a person looks for this._

## Rules: Core checks (20)

Run on: Every contract

- **Text missing from the file** (`R-CUT`). Finds pages of a PDF that hold a picture and no text (usually a scan), and clauses that stop in the middle of a sentence and jump to a later item of a list. Somebody has to read the original there.
- **Instruction aimed at automated reviewers** (`R-INJECT`). Finds text that tries to instruct an AI or automated tool (for example 'ignore previous instructions'). The app treats such text as data, never follows it, and stops the online form until a person confirms where it came from.
- **Cross-reference points to nothing** (`R-XREF`). Checks every internal reference (Section 4.1(h), Article IV, Part F) against the sections, clauses and parts that actually exist. References to statutes ('Section 2(a)(51) of the Investment Company Act') are skipped.
- **A range of clauses stops too early or includes itself** (`R-RANGE`). “the statements in paragraphs (a) through (y)”: checks the range against the list it names. Flags a range that includes the clause it stands in while the list goes on after it, or one that leaves out later clauses that begin like the ones it covers.
- **A reference points to the wrong annex** (`R-TARGET`). Compares what a sentence says it will find in an annex, exhibit or schedule (“the account specified in Annex B”) with the title of that annex. Flags it when the title is about something else and another annex carries the right title.
- **Referenced annex, exhibit or schedule is missing** (`R-ATTACH`). Every Annex, Exhibit, Schedule or Appendix mentioned in the text must be attached. A missing attachment, or a page that only says '[See attached]', stops the online form because its fields cannot be built.
- **Numbering gap, repeat or wrong order** (`R-NUMBER`). Checks that articles, sections, annexes, parts and lettered clauses (a), (b), (c) run in sequence without gaps or repeats, and that an (a) inside a sentence has a (b).
- **Capitalized term used but never defined** (`R-TERM-UNDEFINED`). Finds capitalized phrases used the way defined terms are used (after 'the', 'any', 'each' or a possessive) that are not defined anywhere in the document and are not a known name, a title or a statute. If the document says such terms take their meaning from another agreement, they are listed once, as one question about that agreement.
- **Defined term never used** (`R-TERM-UNUSED`). Lists terms that are defined but never used outside their own definition. Usually harmless, but often a sign that a clause was deleted or renamed.
- **Term defined more than once** (`R-TERM-DUPLICATE`). Finds terms defined in more than one place. If the definitions differ, the meaning depends on which one applies, so it goes to counsel.
- **One term defined in two different places** (`R-TERM-SOURCE`). A term that this document defines, and that another line says is defined in a different agreement. The two definitions can differ, so an investor could answer yes under one and no under the other.
- **The document calls itself by a second name** (`R-NAME`). Collects what the document calls itself (“this Subscription Agreement”) and flags another name that is used the same way and is never defined. A reader can think that a separate document exists.
- **Defined term written in lower case** (`R-TERM-CASE`). Finds places where a multi-word defined term is written in lower case after 'the' (e.g. 'the partnership agreement'), which leaves it unclear whether the defined meaning applies.
- **Spelling** (`R-SPELL`). Flags known misspellings, and words that are not in an English dictionary but are one letter away from a word that is (or from a word used elsewhere in the document). Unknown words with no close match, such as names and jargon, are left alone.
- **Repeated or swapped word** (`R-REPEAT`). Finds the same word typed twice in a row ('the the', 'or (ii) or'), and an article followed by a word it cannot stand before ('registered an as adviser').
- **Unfilled placeholder or drafting note** (`R-PLACEHOLDER`). Finds drafting placeholders left in the text, such as [●], [TBD], [INSERT DATE], [RATE] or [Note: ...]. Fill-in blanks meant for the investor (Name: ____) and check boxes [ ] are form fields and are not flagged.
- **Amount in words does not match amount in figures** (`R-AMOUNT`). Compares numbers written twice, such as 'five million U.S. dollars (US$500,000)' or 'ten (10) Business Days', and flags any mismatch. Which one is right is a question for counsel.
- **Key term stated differently in two places** (`R-FACT`). Reads key terms with their clause anchors (minimum commitment, Final Closing date, management fee, governing law, notice period) and flags any term that has two different values. These usually become form validation rules, so a conflict stops the online form.
- **The same record is kept for two different periods** (`R-PERIOD`). Reads how long records, evidence or copies have to be kept, and from when. Flags two different periods for the same kind of record with the same starting point.
- **Vague deadline or ambiguous connector** (`R-VAGUE`). Flags payment or funding obligations whose deadline is vague ('within a reasonable time', 'promptly'), the connector 'and/or', and 'either' with no 'or' after it.

## Rules: Subscription document pack (9)

Run on: Fund subscription agreements and questionnaires

- **Subscription package is complete** (`S-PACKAGE`). Checks that the package contains the parts a subscription normally needs: investor questionnaire, AML/KYC requirements, tax form, signature page and eligibility representations.
- **Investor eligibility standard is consistent** (`S-ELIGIBILITY`). A fund that requires every investor to be a Qualified Purchaser cannot also accept investors who are only Accredited Investors. Flags documents that say both.
- **AML/KYC list covers every investor type** (`S-AML-COVERAGE`). Each investor type the questionnaire offers (individual, entity, trust, partnership, ...) should have its own AML/KYC document list.
- **Investor path simulation** (`S-PATHS`). Simulates each investor type (and each answer to the yes/no questions the routing depends on) walking through the questionnaire, following its own instructions. Flags investors sent to a part written for another investor type, ineligible investors told to continue, and investor types given no instructions.
- **Legal limit is out of date** (`S-LIMIT`). Compares the qualified client, accredited investor and qualified purchaser amounts with the U.S. rules in force on the day the document is reviewed (list checked December 23, 2026). A lower amount lets in investors who no longer qualify. A higher one is the fund's choice and is not reported.
- **One tax form asked of every investor** (`S-TAX`). Form W-9 is for U.S. persons and Form W-8 for everyone else. Flags a package that lets both kinds of investor in and asks for only one of the two forms.
- **Somebody has no place to sign** (`S-SIGN`). Looks at the signature pages: joint investors with one signature line, a fund that accepts or rejects subscriptions and has no place to accept, a fund that can accept part of the amount and has no place to write how much, and a page that names the documents it signs and leaves one out.
- **Questions that cannot be answered as asked** (`S-ANSWERS`). Looks at the instructions above boxes and initials: “check all that apply” over statements that each need a true or false, a list of statuses that never says what to do when none or several fit, and two boxes that should be opposites with words missing from one.
- **A form to complete that is not in the file** (`S-FORM`). Finds a supplement, questionnaire or form that the investor has to complete, that has no page in the file, and that nobody says will come later.
