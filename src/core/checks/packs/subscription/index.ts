// Subscription pack: fund subscription agreements, investor questionnaires and AML/KYC lists.
import type { PackDef } from "../../util";
import { answers, formsToComplete } from "./answers";
import { investorPaths } from "./investor-paths";
import { legalLimits } from "./limits";
import { amlCoverage, packageCompleteness, qpConsistency } from "./package";
import { signatureBlocks } from "./signatures";
import { taxForms } from "./tax";

export const subscriptionPack: PackDef = {
  id: "subscription",
  name: "Subscription document pack",
  appliesTo: "Fund subscription agreements and questionnaires",
  applies: (doc) => doc.docType === "subscription-agreement",
  checks: [
    packageCompleteness,
    qpConsistency,
    amlCoverage,
    investorPaths,
    legalLimits,
    taxForms,
    signatureBlocks,
    answers,
    formsToComplete,
  ],
};
