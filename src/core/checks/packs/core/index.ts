// Core pack: runs on every contract.
import type { PackDef } from "../../util";
import { embeddedInstructions, factConsistency } from "./integrity";
import { crossReferences, missingAttachments, numbering } from "./references";
import { duplicateDefinitions, termCase, undefinedTerms, unusedDefinitions } from "./terms";
import { placeholders, repeatedWords, spelling, vagueWording, wordsVsFigures } from "./text";

export const corePack: PackDef = {
  id: "core",
  name: "Core checks",
  appliesTo: "Every contract",
  applies: () => true,
  checks: [
    embeddedInstructions,
    crossReferences,
    missingAttachments,
    numbering,
    undefinedTerms,
    unusedDefinitions,
    duplicateDefinitions,
    termCase,
    spelling,
    repeatedWords,
    placeholders,
    wordsVsFigures,
    factConsistency,
    vagueWording,
  ],
};
