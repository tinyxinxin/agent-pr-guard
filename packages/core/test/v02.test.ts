import { describe, expect, it } from "vitest";
import {
  analyze,
  applyPacks,
  buildPrompt,
  buildRuleContext,
  DEFAULT_CONFIG,
  mergeConfig,
  PACKS,
  PACK_NAMES,
  parseConfigObject,
  reviewWithLlm,
  scoreRisk,
  withLlmReview,
  type Evidence,
  type PullRequestContext
} from "../src/index.js";

const basePr = (overrides: Partial<PullRequestContext> = {}): PullRequestContext => ({
  number: 2,
  title: "Agent change",
  body: "",
  author: "claude-code",
  files: [],
  ...overrides
});

describe("rule packs", () => {
  it("exposes the five packs", () => {
    expect(PACK_NAMES.sort()).toEqual(["go", "iac", "java", "node", "python"]);
    expect(Object.keys(PACKS)).toHaveLength(5);
  });

  it("adds node paths and test patterns without touching weights", () => {
    const out = applyPacks(DEFAULT_CONFIG, ["node"]);
    expect(out.sensitivePaths).toContain("**/package.json");
    expect(out.testPatterns).toContain("**/*.spec.ts");
    expect(out.weights).toEqual(DEFAULT_CONFIG.weights);
    expect(out.thresholds).toEqual(DEFAULT_CONFIG.thresholds);
  });

  it("dedupes when a pack repeats a default pattern", () => {
    const out = applyPacks(DEFAULT_CONFIG, ["iac"]);
    const count = out.sensitivePaths.filter((p) => p === "**/.github/workflows/**").length;
    expect(count).toBe(1);
  });

  it("rejects unknown packs", () => {
    expect(() => applyPacks(DEFAULT_CONFIG, ["rust"])).toThrow(/Unknown rule pack/);
  });

  it("makes a go test file suppress missing-tests after the go pack is enabled", () => {
    const pr = basePr({
      files: [
        { path: "pkg/a.go", status: "modified", additions: 10, deletions: 0 },
        { path: "pkg/a_test.go", status: "added", additions: 8, deletions: 0 }
      ]
    });
    const cfg = applyPacks(DEFAULT_CONFIG, ["go"]);
    const ids = scoreRisk(pr, buildRuleContext(pr, cfg)).reasons.map((r) => r.ruleId);
    expect(ids).not.toContain("missing-tests");
  });

  it("fills per-file explanations for the review order", () => {
    const pr = basePr({
      files: [
        { path: "README.md", status: "modified", additions: 50, deletions: 0 },
        { path: "src/auth/token.ts", status: "modified", additions: 3, deletions: 0 }
      ]
    });
    const risk = scoreRisk(pr);
    expect(risk.fileExplanations).toHaveLength(2);
    const first = risk.fileExplanations[0];
    expect(first.path).toBe("src/auth/token.ts");
    expect(first.reasons.map((r) => r.ruleId)).toContain("auth-change");
  });
});

describe("config parsing", () => {
  it("merges packs and llm from an object", () => {
    const cfg = parseConfigObject({ packs: ["python"], llm: { enabled: true, model: "local-model" } });
    expect(cfg.sensitivePaths).toContain("**/alembic/**");
    expect(cfg.llm?.enabled).toBe(true);
    expect(cfg.llm?.model).toBe("local-model");
  });

  it("keeps llm disabled by default", () => {
    expect(DEFAULT_CONFIG.llm?.enabled ?? false).toBe(false);
    expect(mergeConfig(DEFAULT_CONFIG, { packs: ["node"] }).llm?.enabled ?? false).toBe(false);
  });
});

describe("llm review", () => {
  it("is skipped when disabled", async () => {
    const pr = basePr({ files: [{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0 }] });
    const cfg = { ...DEFAULT_CONFIG, llm: { enabled: false } };
    const evidence = { risk: analyze(pr, cfg).risk } as Evidence;
    const review = await reviewWithLlm(pr, cfg, evidence.risk.level);
    expect(review.status).toBe("skipped");
    expect(review.reason).toMatch(/disabled/);
  });

  it("is skipped below minLevel", async () => {
    const pr = basePr({ files: [{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0 }] });
    const cfg = { ...DEFAULT_CONFIG, llm: { enabled: true, endpoint: "http://x", model: "m", minLevel: "high" as const } };
    const review = await reviewWithLlm(pr, cfg, "medium");
    expect(review.status).toBe("skipped");
    expect(review.reason).toMatch(/below minLevel/);
  });

  it("reports an error when the endpoint is missing", async () => {
    const pr = basePr({ files: [{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0 }] });
    const prev = process.env.AGENT_PR_GUARD_LLM_API_KEY;
    process.env.AGENT_PR_GUARD_LLM_API_KEY = "test-key";
    try {
      const cfg = { ...DEFAULT_CONFIG, llm: { enabled: true, minLevel: "high" as const } };
      const review = await reviewWithLlm(pr, cfg, "high");
      expect(review.status).toBe("error");
      expect(review.reason).toMatch(/missing llm\.endpoint or llm\.model/);
    } finally {
      if (prev === undefined) delete process.env.AGENT_PR_GUARD_LLM_API_KEY;
      else process.env.AGENT_PR_GUARD_LLM_API_KEY = prev;
    }
  });

  it("parses a successful OpenAI-compatible response", async () => {
    const pr = basePr({
      files: [{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0, patch: "+const x = 1;" }]
    });
    const cfg = { ...DEFAULT_CONFIG, llm: { enabled: true, endpoint: "http://llm.local/v1", model: "test-model", minLevel: "high" as const } };
    const prev = process.env.AGENT_PR_GUARD_LLM_API_KEY;
    process.env.AGENT_PR_GUARD_LLM_API_KEY = "test-key";
    const fakeFetch = (async () =>
      ({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "Looks fine",
                  findings: [{ file: "src/a.ts", line: 1, note: "check the constant", severity: "warning" }, { note: "" }]
                })
              }
            }
          ]
        })
      }) as unknown as Response) as unknown as typeof fetch;
    try {
      const review = await reviewWithLlm(pr, cfg, "high", fakeFetch);
      expect(review.status).toBe("ok");
      expect(review.model).toBe("test-model");
      expect(review.summary).toBe("Looks fine");
      expect(review.findings).toHaveLength(1);
      expect(review.findings?.[0].severity).toBe("warning");
    } finally {
      if (prev === undefined) delete process.env.AGENT_PR_GUARD_LLM_API_KEY;
      else process.env.AGENT_PR_GUARD_LLM_API_KEY = prev;
    }
  });

  it("returns error on invalid JSON content", async () => {
    const pr = basePr({ files: [{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0 }] });
    const cfg = { ...DEFAULT_CONFIG, llm: { enabled: true, endpoint: "http://llm.local/v1", model: "m", minLevel: "high" as const } };
    const prev = process.env.AGENT_PR_GUARD_LLM_API_KEY;
    process.env.AGENT_PR_GUARD_LLM_API_KEY = "test-key";
    const fakeFetch = (async () =>
      ({ ok: true, json: async () => ({ choices: [{ message: { content: "not json" } }] }) }) as unknown as Response) as unknown as typeof fetch;
    try {
      const review = await reviewWithLlm(pr, cfg, "high", fakeFetch);
      expect(review.status).toBe("error");
      expect(review.reason).toMatch(/not valid JSON/);
    } finally {
      if (prev === undefined) delete process.env.AGENT_PR_GUARD_LLM_API_KEY;
      else process.env.AGENT_PR_GUARD_LLM_API_KEY = prev;
    }
  });

  it("builds a bounded prompt containing file paths", () => {
    const pr = basePr({
      files: [
        { path: "src/a.ts", status: "modified", additions: 5, deletions: 1, patch: "+x" },
        { path: "src/big.ts", status: "added", additions: 9000, deletions: 0, patch: `+${"x".repeat(5000)}` }
      ]
    });
    const prompt = buildPrompt(pr, DEFAULT_CONFIG);
    expect(prompt.user).toContain("src/a.ts");
    expect(prompt.user).toContain("src/big.ts");
    expect(prompt.user.length).toBeLessThan(20000);
  });

  it("attaches llmReview only when enabled", async () => {
    const pr = basePr({ files: [{ path: "src/a.ts", status: "modified", additions: 1, deletions: 0 }] });
    const result = analyze(pr);
    const evidence = { risk: result.risk, findings: result.findings, decision: result.decision } as Evidence;
    const unchanged = await withLlmReview(evidence, pr, { ...DEFAULT_CONFIG, llm: { enabled: false } });
    expect(unchanged.llmReview).toBeUndefined();
  });
});
