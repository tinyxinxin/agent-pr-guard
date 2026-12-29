#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  analyze,
  buildEvidence,
  DEFAULT_CONFIG,
  loadConfigFile,
  withLlmReview,
  type GuardConfig,
  type PullRequestContext
} from "@agent-pr-guard/core";
import { parseGitDiff } from "./diff.js";
import { renderMarkdown, renderTerminal, renderExplain } from "./render.js";

const HELP = `agent-pr-guard — risk-tiered, evidence-first guard for AI-generated pull requests

Usage:
  agent-pr-guard check [--range <rev-range>] [--config <file>] [--json] [--explain]
                       [--evidence <file>] [--llm] [--title <text>] [--author <name>]
  agent-pr-guard --help

Options for "check":
  --range <rev>       Git revision range, defaults to HEAD~1..HEAD.
  --config <file>     Path to a YAML config file (defaults to .agent-pr-guard.yml if present).
  --json              Print the evidence JSON instead of the human summary.
  --explain           Print a per-file explanation of the review order.
  --evidence <file>   Also write the evidence JSON to <file>.
  --llm               Enable the optional model-assisted review (requires endpoint/model/api key
                      in the config and the key in the env var named by llm.apiKeyEnv).
  --title <text>      PR title to display in the report.
  --author <name>     PR author login to display in the report.

Exit codes:
  0  pass (no human review required by the current policy)
  2  human review recommended
  3  blocked by a configured policy rule
  1  usage error
`;

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

async function loadConfig(configPath: string | undefined, cwd: string): Promise<GuardConfig> {
  if (configPath) return loadConfigFile(resolve(cwd, configPath));
  for (const candidate of [".agent-pr-guard.yml", ".agent-pr-guard.yaml"]) {
    try {
      return await loadConfigFile(resolve(cwd, candidate));
    } catch {
      // try next candidate
    }
  }
  return DEFAULT_CONFIG;
}

function buildContext(range: string, title?: string, author?: string): PullRequestContext {
  const diff = git(["diff", "--no-color", "-U3", range]);
  const { files } = parseGitDiff(diff);
  const headSha = git(["rev-parse", "HEAD"]).trim();
  const authorLogin = author ?? git(["log", "-1", "--format=%an"]).trim();
  return {
    title: title ?? git(["log", "-1", "--format=%s"]).trim(),
    author: authorLogin,
    authorIsBot: /\[bot\]$/i.test(authorLogin),
    headSha,
    files
  };
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      range: { type: "string" },
      config: { type: "string" },
      json: { type: "boolean" },
      explain: { type: "boolean" },
      evidence: { type: "string" },
      llm: { type: "boolean" },
      title: { type: "string" },
      author: { type: "string" }
    }
  });

  if (values.help || positionals.length === 0) {
    process.stdout.write(HELP);
    return values.help ? 0 : 1;
  }

  const command = positionals[0];
  if (command !== "check") {
    process.stderr.write(`Unknown command: ${command}\n\n${HELP}`);
    return 1;
  }

  const cwd = process.cwd();
  const config = await loadConfig(values.config, cwd);
  if (values.llm) {
    config.llm = { ...(config.llm ?? {}), enabled: true };
  }
  const range = values.range ?? "HEAD~1..HEAD";
  let context: PullRequestContext;
  try {
    context = buildContext(range, values.title, values.author);
  } catch (error) {
    process.stderr.write(`Failed to read git diff for range ${range}: ${(error as Error).message}\n`);
    return 1;
  }

  const result = analyze(context, config);
  let evidence = buildEvidence(context, result);
  evidence = await withLlmReview(evidence, context, config);

  if (values.evidence) {
    await writeFile(resolve(cwd, values.evidence), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  }

  if (values.json) {
    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  } else {
    const parts = [renderTerminal(evidence)];
    if (values.explain) parts.push("", renderExplain(evidence));
    parts.push("", "---", "", renderMarkdown(evidence));
    process.stdout.write(`${parts.join("\n")}\n`);
  }

  if (result.decision === "block") return 3;
  if (result.decision === "review") return 2;
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    process.stderr.write(`${(error as Error).stack ?? error}\n`);
    process.exit(1);
  });
