#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  analyze,
  buildEvidence,
  DEFAULT_CONFIG,
  loadConfigFile,
  PACK_NAMES,
  RULE_META,
  toSarif,
  withLlmReview,
  type GuardConfig,
  type PullRequestContext
} from "@agent-pr-guard/core";
import { parseGitDiff } from "./diff.js";
import { renderExplain, renderMarkdown, renderRules, renderTerminal } from "./render.js";

const HELP = `agent-pr-guard — risk-tiered, evidence-first guard for AI-generated pull requests

Usage:
  agent-pr-guard check [--range <rev-range>] [--config <file>] [--json] [--explain]
                       [--evidence <file>] [--sarif <file>] [--fail-on <level>]
                       [--llm] [--title <text>] [--author <name>]
  agent-pr-guard init [--force]
  agent-pr-guard rules [--config <file>]
  agent-pr-guard --help

Commands:
  check               Analyze a git diff range and print the risk report.
  init                Write a starter .agent-pr-guard.yml in the current directory.
  rules               Print the rule catalogue with default weights.

Options for "check":
  --range <rev>       Git revision range, defaults to HEAD~1..HEAD.
  --config <file>     Path to a YAML config file (defaults to .agent-pr-guard.yml if present).
  --json              Print the evidence JSON instead of the human summary.
  --explain           Print a per-file explanation of the review order.
  --evidence <file>   Also write the evidence JSON to <file>.
  --sarif <file>      Also write a SARIF 2.1.0 report to <file> (for GitHub code scanning).
  --fail-on <level>   Lowest decision that exits non-zero: review (default) or block.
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

export const STARTER_CONFIG = `version: 1

# Starter configuration written by "agent-pr-guard init".
# Everything is optional; remove a key to use the default.

thresholds:
  medium: 30
  high: 65

largeDiffLines: 400
maxFiles: 30

# Extra sensitive globs on top of the built-in defaults.
sensitivePaths:
  - "**/auth/**"
  - "**/migrations/**"

# Framework packs: ${PACK_NAMES.join(", ")}
packs: []

# Rule ids that should hard-block instead of just recommending review.
# Example: [suspicious-content]
blockOn: []

# Optional model-assisted review. Disabled unless enabled: true (or --llm).
# llm:
#   enabled: false
#   endpoint: https://api.openai.com/v1
#   model: gpt-4o-mini
#   apiKeyEnv: AGENT_PR_GUARD_LLM_API_KEY
#   minLevel: high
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

async function runCheck(values: {
  range?: string;
  config?: string;
  json?: boolean;
  explain?: boolean;
  evidence?: string;
  sarif?: string;
  failOn?: string;
  llm?: boolean;
  title?: string;
  author?: string;
}): Promise<number> {
  const cwd = process.cwd();
  const config = await loadConfig(values.config, cwd);
  if (values.llm) {
    config.llm = { ...(config.llm ?? {}), enabled: true };
  }
  if (values.failOn && values.failOn !== "review" && values.failOn !== "block") {
    process.stderr.write(`--fail-on must be "review" or "block"\n`);
    return 1;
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
  if (values.sarif) {
    await writeFile(resolve(cwd, values.sarif), `${JSON.stringify(toSarif(evidence), null, 2)}\n`, "utf8");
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
  if (values.failOn === "block") return 0;
  if (result.decision === "review") return 2;
  return 0;
}

async function runInit(force: boolean): Promise<number> {
  const target = resolve(process.cwd(), ".agent-pr-guard.yml");
  if (existsSync(target) && !force) {
    process.stderr.write(`.agent-pr-guard.yml already exists (use --force to overwrite)\n`);
    return 1;
  }
  await mkdir(process.cwd(), { recursive: true });
  await writeFile(target, STARTER_CONFIG, "utf8");
  process.stdout.write(`Wrote ${target}\n`);
  return 0;
}

async function runRules(configPath: string | undefined): Promise<number> {
  const config = await loadConfig(configPath, process.cwd());
  process.stdout.write(`${renderRules(config, RULE_META)}\n`);
  return 0;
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
      sarif: { type: "string" },
      "fail-on": { type: "string" },
      llm: { type: "boolean" },
      title: { type: "string" },
      author: { type: "string" },
      force: { type: "boolean" }
    }
  });

  if (values.help || positionals.length === 0) {
    process.stdout.write(HELP);
    return values.help ? 0 : 1;
  }

  const command = positionals[0];
  if (command === "check") {
    return runCheck({
      range: values.range,
      config: values.config,
      json: values.json,
      explain: values.explain,
      evidence: values.evidence,
      sarif: values.sarif,
      failOn: values["fail-on"] as string | undefined,
      llm: values.llm,
      title: values.title,
      author: values.author
    });
  }
  if (command === "init") return runInit(Boolean(values.force));
  if (command === "rules") return runRules(values.config);

  process.stderr.write(`Unknown command: ${command}\n\n${HELP}`);
  return 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    process.stderr.write(`${(error as Error).stack ?? error}\n`);
    process.exit(1);
  });
