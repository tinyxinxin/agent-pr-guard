import { createHash } from "node:crypto";
import type { Evidence, GuardResult, PullRequestContext } from "./types.js";
import { scoreRisk } from "./risk.js";

export const EVIDENCE_SCHEMA_VERSION = "1.0";
export const TOOL_NAME = "agent-pr-guard";
export const TOOL_VERSION = "0.2.0";
export const RULES_VERSION = "default-2026-12+build2";

/**
 * Computes a stable digest over the PR shape (paths, status, line counts) without
 * embedding file contents, so the evidence package can be shared safely.
 */
export function inputDigest(pr: PullRequestContext): string {
  const normalized = [...pr.files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => ({
      path: f.path,
      previousPath: f.previousPath ?? null,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      binary: Boolean(f.binary)
    }));
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export function buildEvidence(
  pr: PullRequestContext,
  result: GuardResult,
  options: { generatedAt?: string } = {}
): Evidence {
  return {
    schemaVersion: EVIDENCE_SCHEMA_VERSION,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    tool: { name: TOOL_NAME, version: TOOL_VERSION, rulesVersion: RULES_VERSION },
    pullRequest: {
      number: pr.number,
      title: pr.title,
      author: pr.author,
      agentAuthored: result.risk.agentAuthored,
      baseSha: pr.baseSha,
      headSha: pr.headSha
    },
    risk: result.risk,
    findings: result.findings,
    decision: result.decision,
    requiresHumanReview: result.requiresHumanReview,
    inputDigest: inputDigest(pr)
  };
}

export function evidenceFor(pr: PullRequestContext, result?: GuardResult): Evidence {
  const r = result ?? { risk: scoreRisk(pr), findings: [], decision: "review", requiresHumanReview: true };
  return buildEvidence(pr, r);
}
