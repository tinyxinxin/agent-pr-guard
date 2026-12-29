import { describe, expect, it } from "vitest";
import { analyze, buildEvidence, RULE_META, ruleWeight, toSarif, DEFAULT_CONFIG, type PullRequestContext } from "../src/index.js";

const pr: PullRequestContext = {
  number: 9,
  title: "Change",
  body: "",
  author: "claude-code",
  files: [
    { path: "src/auth/session.ts", status: "modified", additions: 4, deletions: 1, patch: "@@ -1,0 +1,1 @@\n+eval(x)" },
    { path: "README.md", status: "modified", additions: 10, deletions: 0 }
  ]
};

describe("rule metadata", () => {
  it("lists 10 rules with a weight key for the scored ones", () => {
    expect(RULE_META).toHaveLength(10);
    const ids = RULE_META.map((r) => r.id);
    expect(ids).toContain("suspicious-content");
    expect(ids).toContain("missing-tests");
    expect(ruleWeight("suspicious-content", DEFAULT_CONFIG)).toBe(DEFAULT_CONFIG.weights.suspiciousContent);
    expect(ruleWeight("nope", DEFAULT_CONFIG)).toBeNull();
  });
});

describe("SARIF export", () => {
  const evidence = buildEvidence(pr, analyze(pr));

  it("is valid SARIF 2.1.0 with driver metadata and rules", () => {
    const sarif = toSarif(evidence) as any;
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.$schema).toContain("sarif-2.1.0");
    expect(sarif.runs).toHaveLength(1);
    const driver = sarif.runs[0].tool.driver;
    expect(driver.name).toBe("agent-pr-guard");
    expect(driver.rules).toHaveLength(10);
    expect(driver.rules.find((r: any) => r.id === "suspicious-content")).toBeTruthy();
  });

  it("maps findings to results with levels and file locations", () => {
    const sarif = toSarif(evidence) as any;
    const results = sarif.runs[0].results;
    expect(results.length).toBe(evidence.findings.length);
    const suspicious = results.find((r: any) => r.ruleId === "suspicious-content");
    expect(suspicious.level).toBe("error");
    expect(suspicious.locations[0].physicalLocation.artifactLocation.uri).toBe("src/auth/session.ts");
  });

  it("carries run-level properties", () => {
    const sarif = toSarif(evidence) as any;
    expect(sarif.runs[0].properties.riskScore).toBe(evidence.risk.score);
    expect(sarif.runs[0].properties.decision).toBe(evidence.decision);
    expect(sarif.runs[0].properties.inputDigest).toHaveLength(64);
  });
});
