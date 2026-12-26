// Public API of the Legal Reviewer engine. Everything here is plain TypeScript with no web
// framework, no network and no storage, so it can be reused by a command-line tool, another API
// or a different interface. Node-only adapters (AI providers, storage, file reading for samples)
// live in src/server.
export * from "./types";
export { extractParagraphs, detectFormat, type SourceFormat } from "./parse/extract";
export { buildDocModel } from "./parse/structure";
export { runRuleChecks, sortIssues } from "./checks/engine";
export { PACKS, packsFor } from "./checks/registry";
export type { CheckDef, PackDef } from "./checks/util";
export { SYSTEM_PROMPT, AiOutputSchema, buildUserPrompt, postProcessAiIssues, type RawAiIssue } from "./checks/ai-layer";
export { simulateInvestorPaths } from "./checks/packs/subscription/investor-paths";
export {
  applyAction,
  readiness,
  summarize,
  statusOf,
  needsHumanReview,
  groupedItems,
  fundAction,
  ActionError,
  type ReviewAction,
} from "./review/workflow";
export { nextStep, readableName, leadText, excerpt } from "./review/present";
export { checklistEmail, checklistHtml } from "./review/export";
export { migrateReview, newReview, CURRENT_SCHEMA_VERSION } from "./review/migrate";
export {
  collectPrecedents,
  matchPrecedents,
  precedentsFor,
  runFundEval,
  type Precedent,
  type PrecedentMatch,
  type FundEval,
} from "./learning/precedents";
export { score, matches, type GoldSet, type GoldItem, type Score } from "./eval/score";
export { CHECKLIST_VERSION, ITEMS, itemOf, type ChecklistItem } from "./signoff/items";
export { readingSections, sectionsOf, type ReadingSection } from "./signoff/sections";
export { gate, viewItems, viewSections, PACKAGE_SIGNATURE, type Gate, type ItemView, type SectionView } from "./signoff/state";
export { carryOver } from "./signoff/carry";
