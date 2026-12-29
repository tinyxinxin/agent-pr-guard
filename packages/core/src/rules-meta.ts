import type { GuardConfig } from "./types.js";

export interface RuleMeta {
  id: string;
  title: string;
  description: string;
  weightKey: keyof import("./types.js").RiskWeights | null;
  defaultSeverity: "error" | "warning" | "info";
}

export const RULE_META: RuleMeta[] = [
  {
    id: "suspicious-content",
    title: "Suspicious added content",
    description:
      "Added lines match a pattern such as curl … | sh, eval(, os.system(, skipped tests, private keys, token-shaped strings, prompt-injection text or rm -rf /.",
    weightKey: "suspiciousContent",
    defaultSeverity: "error"
  },
  {
    id: "auth-change",
    title: "Auth / access-control change",
    description: "Touches auth, session, token, permission or credential code.",
    weightKey: "authCrypto",
    defaultSeverity: "warning"
  },
  {
    id: "migration-change",
    title: "Migration or schema change",
    description: "Touches migration directories or schema files.",
    weightKey: "migrationChange",
    defaultSeverity: "warning"
  },
  {
    id: "sensitive-path",
    title: "Sensitive path",
    description: "Matches a configured sensitive glob such as .env*, .github/workflows/** or infra/**.",
    weightKey: "sensitivePath",
    defaultSeverity: "warning"
  },
  {
    id: "missing-tests",
    title: "Missing tests",
    description: "Changes code files but adds or modifies no test file.",
    weightKey: "missingTests",
    defaultSeverity: "warning"
  },
  {
    id: "ci-change",
    title: "CI configuration change",
    description: "Touches GitHub Actions, GitLab CI, Jenkins, CircleCI, Travis or Azure Pipelines.",
    weightKey: "ciChange",
    defaultSeverity: "warning"
  },
  {
    id: "dependency-change",
    title: "Dependency change",
    description: "Touches a dependency manifest or lockfile.",
    weightKey: "dependencyChange",
    defaultSeverity: "warning"
  },
  {
    id: "large-diff",
    title: "Large diff",
    description: "More changed lines than largeDiffLines.",
    weightKey: "largeDiff",
    defaultSeverity: "info"
  },
  {
    id: "too-many-files",
    title: "Too many files",
    description: "More changed files than maxFiles.",
    weightKey: "tooManyFiles",
    defaultSeverity: "info"
  },
  {
    id: "binary-file",
    title: "Binary file changed",
    description: "Changes a binary file that cannot be reviewed as a diff.",
    weightKey: "binaryFile",
    defaultSeverity: "warning"
  }
];

export function ruleWeight(id: string, config: GuardConfig): number | null {
  const meta = RULE_META.find((r) => r.id === id);
  if (!meta || !meta.weightKey) return null;
  return config.weights[meta.weightKey];
}
