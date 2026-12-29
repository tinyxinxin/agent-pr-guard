import { describe, it, expect } from "vitest";
import { renderMarkdownForGitHub } from "../src/render.js";
import { toInlineComments } from "../src/inline.js";
import type { Evidence } from "@agent-pr-guard/core";

const evidence: Evidence = {
  schemaVersion: "1.0",
  generatedAt: "2026-12-29T00:00:00.000Z",
  tool: { name: "agent-pr-guard", version: "0.3.0", rulesVersion: "default-2026-12+build3" },
  pullRequest: { number: 7, title: "AI change", author: "claude-code", agentAuthored: true, headSha: "abc" },
  risk: {
    score: 48,
    level: "medium",
    reasons: [{ ruleId: "auth-change", weight: 16, message: "Changes auth", files: ["src/auth/session.ts"] }],
    reviewOrder: [{ path: "src/auth/session.ts", priority: 33 }],
    fileExplanations: [{ path: "src/auth/session.ts", priority: 33, reasons: [{ ruleId: "auth-change", weight: 16, message: "Changes auth", files: ["src/auth/session.ts"] }] }],
    agentAuthored: true
  },
  findings: [{ ruleId: "auth-change", severity: "warning", message: "Changes auth", files: ["src/auth/session.ts"] }],
  decision: "review",
  requiresHumanReview: true,
  inputDigest: "a".repeat(64)
};

describe("github render", () => {
  it("renders risk, decision and reasons", () => {
    const md = renderMarkdownForGitHub(evidence);
    expect(md).toContain("risk **48/100**");
    expect(md).toContain("auth-change");
    expect(md).toContain("src/auth/session.ts");
    expect(md).toContain("agent/automation-authored");
    expect(md).toContain("Evidence JSON");
  });

  it("renders model-assisted review when present", () => {
    const md = renderMarkdownForGitHub({
      ...evidence,
      llmReview: { status: "ok", model: "m", summary: "looks ok", findings: [{ file: "a.ts", line: 3, note: "check", severity: "info" }] }
    });
    expect(md).toContain("Model-assisted review");
    expect(md).toContain("looks ok");
    expect(md).toContain("a.ts:3");
  });

  it("renders error state without throwing", () => {
    const md = renderMarkdownForGitHub({ ...evidence, llmReview: { status: "error", reason: "HTTP 500" } });
    expect(md).toContain("HTTP 500");
  });
});

describe("inline comment conversion", () => {
  it("maps suspicious hits to new-file line numbers, deduped per line", () => {
    const lines = toInlineComments([
      {
        path: "scripts/deploy.sh",
        hits: [
          { id: "shell-pipe-exec", label: "pipes to shell", line: "curl x | sh", lineNumber: 10 },
          { id: "shell-pipe-exec", label: "pipes to shell", line: "curl y | sh", lineNumber: 10 },
          { id: "eval", label: "calls eval", line: "eval(z)", lineNumber: 12 },
          { id: "eval", label: "calls eval", line: "eval(q)", lineNumber: undefined }
        ]
      }
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ file: "scripts/deploy.sh", line: 10 });
    expect(lines[1]).toMatchObject({ file: "scripts/deploy.sh", line: 12 });
    expect(lines[0].body).toContain("pipes to shell");
    expect(lines[0].body).toContain("agent-pr-guard");
  });

  it("drops hits without a line number", () => {
    expect(toInlineComments([{ path: "x.ts", hits: [{ id: "eval", label: "calls eval", line: "eval(1)" }] }])).toHaveLength(0);
  });
});
