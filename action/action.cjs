#!/usr/bin/env node
// agent-pr-guard GitHub Action entry point.
// Runs the built CLI on a git range, then publishes decision/score/level as
// step outputs. Kept plain CommonJS so `runs.using: node20` works without a build.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function input(name, fallback) {
  // GitHub Actions exposes inputs as INPUT_<NAME> with spaces replaced by "_",
  // keeping hyphens (INPUT_FAIL-ON), while some docs/tools use underscores.
  const upper = name.toUpperCase();
  const keys = [`INPUT_${upper}`, `INPUT_${upper.replace(/-/g, "_")}`];
  for (const key of keys) {
    const v = process.env[key];
    if (v !== undefined && v !== "") return v;
  }
  return fallback;
}

function ensureBuilt(cli) {
  if (fs.existsSync(cli)) return true;
  const repoRoot = path.join(__dirname, "..");
  console.log("agent-pr-guard: CLI build not found, building the action's own workspace...");
  const hasPnpm = spawnSync("pnpm", ["--version"], { shell: true, encoding: "utf8" }).status === 0;
  const install = hasPnpm
    ? spawnSync("pnpm", ["install", "--frozen-lockfile"], { cwd: repoRoot, stdio: "inherit", shell: true })
    : spawnSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: repoRoot, stdio: "inherit", shell: true });
  if (install.status !== 0) {
    console.error("agent-pr-guard: dependency install failed");
    return false;
  }
  const build = spawnSync("pnpm", ["-r", "build"], { cwd: repoRoot, stdio: "inherit", shell: true });
  return build.status === 0 && fs.existsSync(cli);
}

function main() {
  const root = process.env.GITHUB_WORKSPACE || process.cwd();
  const cli = path.join(__dirname, "..", "packages", "cli", "dist", "bin.js");
  if (!ensureBuilt(cli)) {
    console.error(`agent-pr-guard: CLI build not found at ${cli}`);
    process.exit(1);
  }

  const range = input("range", "HEAD~1..HEAD");
  const configPath = input("config", "");
  const failOn = input("fail-on", "review");
  const evidencePath = input("evidence", "agent-pr-guard-evidence.json");
  const sarifPath = input("sarif", "agent-pr-guard.sarif");

  const args = [cli, "check", "--range", range, "--json", "--evidence", evidencePath, "--fail-on", failOn];
  if (configPath) args.push("--config", configPath);
  if (sarifPath) args.push("--sarif", sarifPath);

  const res = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
  const evidenceFile = path.resolve(root, evidencePath);

  if (res.stdout) process.stdout.write(res.stdout.slice(0, 20000));
  if (res.stderr) process.stderr.write(res.stderr);

  let decision = "";
  let score = "";
  let level = "";
  try {
    const evidence = JSON.parse(fs.readFileSync(evidenceFile, "utf8"));
    decision = evidence.decision;
    score = String(evidence.risk && evidence.risk.score);
    level = evidence.risk && evidence.risk.level;
  } catch (error) {
    console.error(`agent-pr-guard: could not read evidence at ${evidenceFile}: ${error.message}`);
  }

  const output = process.env.GITHUB_OUTPUT;
  if (output) {
    fs.appendFileSync(output, `decision=${decision}\nscore=${score}\nlevel=${level}\n`, "utf8");
  }
  console.log(`agent-pr-guard: decision=${decision} score=${score} level=${level}`);
  process.exit(res.status === null ? 1 : res.status);
}

main();
