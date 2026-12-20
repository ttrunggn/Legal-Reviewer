// Subscription pack: fund subscription agreements, investor questionnaires and AML/KYC lists.
import type { PackDef } from "../../util";
import { investorPaths } from "./investor-paths";
import { amlCoverage, packageCompleteness, qpConsistency } from "./package";

export const subscriptionPack: PackDef = {
  id: "subscription",
  name: "Subscription document pack",
  appliesTo: "Fund subscription agreements and questionnaires",
  applies: (doc) => doc.docType === "subscription-agreement",
  checks: [packageCompleteness, qpConsistency, amlCoverage, investorPaths],
};
