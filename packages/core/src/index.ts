export * from "./types.js";
export { DEFAULT_CONFIG } from "./config.js";
export { mergeConfig, loadConfigFile } from "./config-loader.js";
export {
  matchesAny,
  isCodeFile,
  isTestFile,
  isDocOrMeta,
  isDependencyFile,
  isCiFile,
  isMigrationFile,
  isAuthFile,
  isBinaryFile,
  isAgentAuthored,
  addedLines,
  scanSuspicious,
  buildRuleContext
} from "./rules.js";
export { scoreRisk, isAgentPullRequest } from "./risk.js";
export { analyze, decide, findingsFor } from "./guard.js";
export { buildEvidence, evidenceFor, inputDigest, EVIDENCE_SCHEMA_VERSION, TOOL_NAME, TOOL_VERSION, RULES_VERSION } from "./evidence.js";
