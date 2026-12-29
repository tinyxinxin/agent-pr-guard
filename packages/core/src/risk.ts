import { DEFAULT_CONFIG as defaultConfig } from "./config.js";
import type { GuardConfig, PullRequestContext, RiskLevel, RiskReason, RiskResult } from "./types.js";
import {
  buildRuleContext,
  isAuthFile,
  isBinaryFile,
  isCiFile,
  isDependencyFile,
  isDocOrMeta,
  isMigrationFile,
  matchesAny,
  scanSuspicious,
  type RuleContext
} from "./rules.js";

interface RuleOutput {
  reasons: RiskReason[];
  /** Per-file priority bumps applied by this rule. */
  filePriority: Map<string, number>;
}

function sensitiveRule(ctx: RuleContext): RuleOutput {
  const files = ctx.pr.files
    .map((f) => f.path)
    .filter((p) => matchesAny(p, ctx.config.sensitivePaths));
  if (files.length === 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "sensitive-path",
        weight: ctx.config.weights.sensitivePath,
        message: `Touches ${files.length} sensitive path(s) (${files.slice(0, 4).join(", ")}${files.length > 4 ? ", …" : ""})`,
        files
      }
    ],
    filePriority: bump(files, ctx.config.weights.sensitivePath)
  };
}

function missingTestsRule(ctx: RuleContext): RuleOutput {
  if (ctx.codeFiles.length === 0) return { reasons: [], filePriority: new Map() };
  if (ctx.testFiles.length > 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "missing-tests",
        weight: ctx.config.weights.missingTests,
        message: `Changes ${ctx.codeFiles.length} code file(s) but no tests`,
        files: ctx.codeFiles.map((f) => f.path)
      }
    ],
    filePriority: new Map()
  };
}

function largeDiffRule(ctx: RuleContext): RuleOutput {
  const total = ctx.pr.files.reduce((sum, f) => sum + f.additions + f.deletions, 0);
  if (total <= ctx.config.largeDiffLines) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "large-diff",
        weight: ctx.config.weights.largeDiff,
        message: `Diff is ${total} changed lines (threshold ${ctx.config.largeDiffLines})`
      }
    ],
    filePriority: new Map()
  };
}

function dependencyRule(ctx: RuleContext): RuleOutput {
  const files = ctx.pr.files.map((f) => f.path).filter(isDependencyFile);
  if (files.length === 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "dependency-change",
        weight: ctx.config.weights.dependencyChange,
        message: `Changes dependency manifest or lockfile (${files.join(", ")})`,
        files
      }
    ],
    filePriority: bump(files, ctx.config.weights.dependencyChange)
  };
}

function ciRule(ctx: RuleContext): RuleOutput {
  const files = ctx.pr.files.map((f) => f.path).filter(isCiFile);
  if (files.length === 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "ci-change",
        weight: ctx.config.weights.ciChange,
        message: `Changes CI configuration (${files.join(", ")})`,
        files
      }
    ],
    filePriority: bump(files, ctx.config.weights.ciChange)
  };
}

function migrationRule(ctx: RuleContext): RuleOutput {
  const files = ctx.pr.files.map((f) => f.path).filter(isMigrationFile);
  if (files.length === 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "migration-change",
        weight: ctx.config.weights.migrationChange,
        message: `Changes database migration or schema (${files.join(", ")})`,
        files
      }
    ],
    filePriority: bump(files, ctx.config.weights.migrationChange)
  };
}

function authRule(ctx: RuleContext): RuleOutput {
  const files = ctx.pr.files.map((f) => f.path).filter(isAuthFile);
  if (files.length === 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "auth-change",
        weight: ctx.config.weights.authCrypto,
        message: `Changes auth/access-control code (${files.slice(0, 4).join(", ")}${files.length > 4 ? ", …" : ""})`,
        files
      }
    ],
    filePriority: bump(files, ctx.config.weights.authCrypto)
  };
}

function binaryRule(ctx: RuleContext): RuleOutput {
  const files = ctx.pr.files.filter(isBinaryFile).map((f) => f.path);
  if (files.length === 0) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "binary-file",
        weight: ctx.config.weights.binaryFile,
        message: `Changes binary file(s) that cannot be diffed (${files.join(", ")})`,
        files
      }
    ],
    filePriority: new Map()
  };
}

function tooManyFilesRule(ctx: RuleContext): RuleOutput {
  const count = ctx.pr.files.length;
  if (count <= ctx.config.maxFiles) return { reasons: [], filePriority: new Map() };
  return {
    reasons: [
      {
        ruleId: "too-many-files",
        weight: ctx.config.weights.tooManyFiles,
        message: `Changes ${count} files (threshold ${ctx.config.maxFiles})`
      }
    ],
    filePriority: new Map()
  };
}

function suspiciousRule(ctx: RuleContext): RuleOutput {
  const reasons: RiskReason[] = [];
  const priority = new Map<string, number>();
  for (const file of ctx.pr.files) {
    const hits = scanSuspicious(file.patch);
    if (hits.length === 0) continue;
    const labels = Array.from(new Set(hits.map((h) => h.label)));
    reasons.push({
      ruleId: "suspicious-content",
      weight: ctx.config.weights.suspiciousContent,
      message: `Added lines contain suspicious pattern(s): ${labels.join("; ")}`,
      files: [file.path]
    });
    priority.set(file.path, (priority.get(file.path) ?? 0) + ctx.config.weights.suspiciousContent);
  }
  if (reasons.length === 0) return { reasons: [], filePriority: new Map() };
  return { reasons: [mergeReasons("suspicious-content", reasons)], filePriority: priority };
}

function mergeReasons(ruleId: string, reasons: RiskReason[]): RiskReason {
  return {
    ruleId,
    weight: Math.max(...reasons.map((r) => r.weight)),
    message: reasons.map((r) => `${r.message}${r.files ? ` [${r.files.join(", ")}]` : ""}`).join(" | "),
    files: Array.from(new Set(reasons.flatMap((r) => r.files ?? [])))
  };
}

function bump(files: string[], amount: number): Map<string, number> {
  return new Map(files.map((f) => [f, amount]));
}

function reviewPriority(file: { path: string; additions: number; deletions: number }, ctx: RuleContext, bumps: Map<string, number>): number {
  let score = bumps.get(file.path) ?? 0;
  const size = file.additions + file.deletions;
  score += Math.min(20, Math.round(Math.log2(size + 1) * 3));
  if (isCiFile(file.path)) score += 10;
  if (isMigrationFile(file.path)) score += 12;
  if (isAuthFile(file.path)) score += 12;
  if (isDependencyFile(file.path)) score += 6;
  if (isDocOrMeta(file.path)) score -= 8;
  if (ctx.testFiles.some((t) => t.path === file.path)) score -= 2;
  return score;
}

const RULES = [
  suspiciousRule,
  authRule,
  migrationRule,
  sensitiveRule,
  missingTestsRule,
  ciRule,
  dependencyRule,
  largeDiffRule,
  tooManyFilesRule,
  binaryRule
];

export function scoreRisk(pr: PullRequestContext, ctx?: RuleContext): RiskResult {
  const context = ctx ?? buildRuleContext(pr, defaultConfigFor(pr));
  const reasons: RiskReason[] = [];
  const allBumps = new Map<string, number>();
  for (const rule of RULES) {
    const out = rule(context);
    reasons.push(...out.reasons);
    for (const [file, amount] of out.filePriority) {
      allBumps.set(file, Math.max(allBumps.get(file) ?? 0, amount));
    }
  }
  const rawScore = reasons.reduce((sum, r) => sum + r.weight, 0);
  const score = Math.min(100, rawScore);
  const level: RiskLevel =
    score >= context.config.thresholds.high ? "high" : score >= context.config.thresholds.medium ? "medium" : "low";
  const reviewOrder = context.pr.files
    .map((f) => ({ path: f.path, priority: reviewPriority(f, context, allBumps) }))
    .sort((a, b) => b.priority - a.priority || a.path.localeCompare(b.path));
  const fileExplanations = reviewOrder.map((entry) => ({
    path: entry.path,
    priority: entry.priority,
    reasons: reasons.filter((reason) => (reason.files ?? []).includes(entry.path))
  }));
  return { score, level, reasons, reviewOrder, fileExplanations, agentAuthored: context.agentAuthored };
}

function defaultConfigFor(_pr: PullRequestContext): GuardConfig {
  return defaultConfig;
}

export function isAgentPullRequest(pr: PullRequestContext, config = defaultConfig): boolean {
  return buildRuleContext(pr, config).agentAuthored;
}
