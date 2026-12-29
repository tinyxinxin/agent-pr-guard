import type { Evidence } from "@agent-pr-guard/core";

function esc(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function renderMarkdownForGitHub(evidence: Evidence): string {
  const r = evidence.risk;
  const lines: string[] = [];
  lines.push(`### Agent PR Guard — risk **${r.score}/100** (${r.level})`);
  lines.push("");
  lines.push(`**Decision:** ${evidence.decision === "pass" ? "pass" : evidence.decision === "block" ? "blocked" : "human review recommended"}${r.agentAuthored ? " · agent/automation-authored PR detected" : ""}`);
  lines.push("");
  lines.push("| Rule | Weight | Why |");
  lines.push("|---|---:|---|");
  if (r.reasons.length === 0) lines.push("| — | 0 | no risk rules fired |");
  for (const reason of r.reasons) lines.push(`| ${esc(reason.ruleId)} | +${reason.weight} | ${esc(reason.message)} |`);
  lines.push("");

  if (r.reviewOrder.length > 0) {
    lines.push("**Suggested review order**");
    r.reviewOrder.slice(0, 20).forEach((entry, i) => lines.push(`${i + 1}. \`${entry.path}\` — priority ${entry.priority}`));
    if (r.reviewOrder.length > 20) lines.push(`… and ${r.reviewOrder.length - 20} more file(s)`);
    lines.push("");
  }

  lines.push("<details><summary>Evidence JSON (input digest, tooling, decision)</summary>");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(evidence, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("</details>");
  lines.push("");
  if (evidence.llmReview) {
    const lr = evidence.llmReview;
    lines.push(`**Model-assisted review** (${lr.status}${lr.model ? `, ${lr.model}` : ""})`);
    if (lr.status !== "ok") lines.push(`- ${lr.reason ?? "not available"}`);
    else {
      if (lr.summary) lines.push(`- ${lr.summary}`);
      for (const f of lr.findings ?? []) lines.push(`- ${f.file ?? "?"}${f.line ? `:${f.line}` : ""} — ${f.note}`);
    }
    lines.push("");
  }
  lines.push("> Risk is a triage estimate, not a correctness verdict. A human remains responsible for the merge decision.");
  return lines.join("\n");
}
