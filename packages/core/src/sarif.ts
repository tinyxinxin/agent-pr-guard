import { RULE_META } from "./rules-meta.js";
import type { Evidence, Finding } from "./types.js";

const SARIF_VERSION = "2.1.0";

function levelFor(finding: Finding): "error" | "warning" | "note" {
  if (finding.ruleId === "suspicious-content") return "error";
  if (finding.severity === "error") return "error";
  if (finding.severity === "warning") return "warning";
  return "note";
}

/**
 * Converts an evidence package into a SARIF 2.1.0 log for GitHub code scanning
 * (`github/codeql-action/upload-sarif`). Only findings that carry file paths
 * become results with locations; the rest are reported without locations.
 */
export function toSarif(evidence: Evidence): Record<string, unknown> {
  const rules = RULE_META.map((r) => ({
    id: r.id,
    name: r.title,
    shortDescription: { text: r.title },
    fullDescription: { text: r.description },
    defaultConfiguration: { level: r.defaultSeverity === "error" ? "error" : r.defaultSeverity === "warning" ? "warning" : "note" }
  }));

  const results = evidence.findings.map((f) => {
    const result: Record<string, unknown> = {
      ruleId: f.ruleId,
      level: levelFor(f),
      message: { text: f.message.replace(/\n/g, " — ").slice(0, 2000) }
    };
    if (f.files && f.files.length > 0) {
      result.locations = f.files.slice(0, 20).map((file) => ({
        physicalLocation: { artifactLocation: { uri: file } }
      }));
    }
    return result;
  });

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: SARIF_VERSION,
    runs: [
      {
        tool: {
          driver: {
            name: evidence.tool.name,
            version: evidence.tool.version,
            informationUri: "https://github.com/tinyxinxin/agent-pr-guard",
            rules
          }
        },
        properties: {
          riskScore: evidence.risk.score,
          riskLevel: evidence.risk.level,
          decision: evidence.decision,
          inputDigest: evidence.inputDigest
        },
        results
      }
    ]
  };
}
