// The first, blind run of the rule checks on the holdout sample (Word copy), shown on the Detection
// quality page. It is a record of one run (docs/holdout-first-run.txt), so it is never recomputed.
export const FIRST_RUN = {
  found: 14,
  total: 18,
  real: 15,
  reported: 20,
  missed: [
    "An instruction to automated review tools, worded differently from the sample the checks were written on (Section 5.3)",
    "Question 3 tells ineligible investors to continue and sign instead of stopping (expected to need the AI layer)",
    "An Investment Period extension with no limit, “for a reasonable period” (expected to need the AI layer)",
    "Trust investors are offered, but the AML list covers only individuals and entities",
  ],
  falseAlarms: [
    "“Saturday”, “Sunday”, “George” and “annum” flagged as misspellings",
    "An AML/KYC list reported missing for entity investors although the document has one",
  ],
};
