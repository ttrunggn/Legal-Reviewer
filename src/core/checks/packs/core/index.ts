// Core pack: runs on every contract.
import type { PackDef } from "../../util";
import { keptPeriods, ownName, ranges, termSources, wrongAnnex } from "./agreement";
import { embeddedInstructions, factConsistency } from "./integrity";
import { cutText } from "./readable";
import { crossReferences, missingAttachments, numbering } from "./references";
import { duplicateDefinitions, termCase, undefinedTerms, unusedDefinitions } from "./terms";
import { placeholders, repeatedWords, spelling, vagueWording, wordsVsFigures } from "./text";

export const corePack: PackDef = {
  id: "core",
  name: "Core checks",
  appliesTo: "Every contract",
  applies: () => true,
  checks: [
    cutText,
    embeddedInstructions,
    crossReferences,
    ranges,
    wrongAnnex,
    missingAttachments,
    numbering,
    undefinedTerms,
    unusedDefinitions,
    duplicateDefinitions,
    termSources,
    ownName,
    termCase,
    spelling,
    repeatedWords,
    placeholders,
    wordsVsFigures,
    factConsistency,
    keptPeriods,
    vagueWording,
  ],
};
