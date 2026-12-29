import { DEFAULT_CONFIG } from "./config.js";
import { buildRuleContext, scanSuspicious } from "./rules.js";
import { scoreRisk } from "./risk.js";
import type { Finding, GuardConfig, GuardResult, PullRequestContext } from "./types.js";

const WARNING_RULES = new Set([
  "sensitive-path",
  "missing-tests",
  "dependency-change",
  "ci-change",
  "migration-change",
  "auth-change",
  "binary-file"
]);

const INFO_RULES = new Set(["large-diff", "too-many-files"]);

export function findingsFor(pr: PullRequestContext, ruleIds: Array<{ ruleId: string; message: string; files?: string[] }>): Finding[] {
  const findings: Finding[] = [];
  for (const reason of ruleIds) {
    let severity: Finding["severity"] = "info";
    if (reason.ruleId === "suspicious-content") severity = "error";
    else if (WARNING_RULES.has(reason.ruleId)) severity = "warning";
    else if (INFO_RULES.has(reason.ruleId)) severity = "info";

    let message = reason.message;
    if (reason.ruleId === "suspicious-content") {
      const samples = pr.files
        .flatMap((f) => scanSuspicious(f.patch).map((hit) => `${f.path}: ${hit.label} — \`${hit.line}\``))
        .slice(0, 5);
      if (samples.length > 0) {
        message = `${message}\n${samples.map((s) => `  - ${s}`).join("\n")}`;
      }
    }

    findings.push({
      ruleId: reason.ruleId,
      severity,
      message,
      files: reason.files
    });
  }
  return findings;
}

export function decide(pr: PullRequestContext, config: GuardConfig): GuardResult {
  const ctx = buildRuleContext(pr, config);
  const risk = scoreRisk(pr, ctx);
  const findings = findingsFor(pr, risk.reasons);

  const blockOn = new Set(config.blockOn ?? []);
  const blocked = findings.some((f) => f.severity === "error" && blockOn.has(f.ruleId)) || risk.reasons.some((r) => blockOn.has(r.ruleId));

  let decision: GuardResult["decision"];
  if (blocked) decision = "block";
  else if (risk.level === "low") decision = "pass";
  else decision = "review";

  return {
    risk,
    findings,
    decision,
    requiresHumanReview: decision !== "pass"
  };
}

export function analyze(pr: PullRequestContext, config: Partial<GuardConfig> = {}): GuardResult {
  const merged: GuardConfig = {
    ...DEFAULT_CONFIG,
    ...config,
    thresholds: { ...DEFAULT_CONFIG.thresholds, ...(config.thresholds ?? {}) },
    weights: { ...DEFAULT_CONFIG.weights, ...(config.weights ?? {}) }
  };
  return decide(pr, merged);
}
