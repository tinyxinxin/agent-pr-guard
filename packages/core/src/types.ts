export type ChangeStatus = "added" | "modified" | "removed" | "renamed" | "copied" | "unknown";

export interface ChangedFile {
  /** Path relative to repository root. */
  path: string;
  /** Previous path when status is "renamed". */
  previousPath?: string;
  status: ChangeStatus;
  additions: number;
  deletions: number;
  /** Unified diff text for this file, when available. */
  patch?: string;
  /** True when Git reports the file as binary. */
  binary?: boolean;
}

export interface PullRequestContext {
  /** 1-based PR number, when known. */
  number?: number;
  title?: string;
  body?: string;
  author?: string;
  /** True when the author login looks like a bot or an agent account. */
  authorIsBot?: boolean;
  baseRef?: string;
  headRef?: string;
  baseSha?: string;
  headSha?: string;
  files: ChangedFile[];
}

export type RiskLevel = "low" | "medium" | "high";

export interface RiskReason {
  ruleId: string;
  weight: number;
  message: string;
  files?: string[];
}

export interface RiskResult {
  score: number;
  level: RiskLevel;
  reasons: RiskReason[];
  /** Files ordered by descending review priority. */
  reviewOrder: Array<{ path: string; priority: number }>;
  agentAuthored: boolean;
}

export interface Finding {
  ruleId: string;
  severity: "info" | "warning" | "error";
  message: string;
  files?: string[];
}

export interface GuardResult {
  risk: RiskResult;
  findings: Finding[];
  decision: "pass" | "review" | "block";
  requiresHumanReview: boolean;
}

export interface RiskWeights {
  sensitivePath: number;
  missingTests: number;
  largeDiff: number;
  dependencyChange: number;
  ciChange: number;
  migrationChange: number;
  authCrypto: number;
  binaryFile: number;
  tooManyFiles: number;
  suspiciousContent: number;
}

export interface GuardConfig {
  thresholds: { medium: number; high: number };
  weights: RiskWeights;
  sensitivePaths: string[];
  testPatterns: string[];
  largeDiffLines: number;
  maxFiles: number;
  /** Rule ids that produce a hard "block" when triggered. Empty by default. */
  blockOn: string[];
}

export interface Evidence {
  schemaVersion: string;
  generatedAt: string;
  tool: { name: string; version: string; rulesVersion: string };
  pullRequest: {
    number?: number;
    title?: string;
    author?: string;
    agentAuthored: boolean;
    baseSha?: string;
    headSha?: string;
  };
  risk: RiskResult;
  findings: Finding[];
  decision: GuardResult["decision"];
  requiresHumanReview: boolean;
  /** SHA-256 of the normalized changed-file list, without file contents. */
  inputDigest: string;
}
