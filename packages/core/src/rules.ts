import picomatch from "picomatch";
import type { ChangedFile, GuardConfig, PullRequestContext } from "./types.js";

export interface RuleContext {
  pr: PullRequestContext;
  config: GuardConfig;
  codeFiles: ChangedFile[];
  testFiles: ChangedFile[];
  agentAuthored: boolean;
}

const DEPENDENCY_FILES = [
  /(^|\/)package\.json$/,
  /(^|\/)pnpm-lock\.yaml$/,
  /(^|\/)package-lock\.json$/,
  /(^|\/)yarn\.lock$/,
  /(^|\/)bun\.lockb?$/,
  /(^|\/)requirements[^/]*\.txt$/,
  /(^|\/)pyproject\.toml$/,
  /(^|\/)poetry\.lock$/,
  /(^|\/)Pipfile(\.lock)?$/,
  /(^|\/)go\.(mod|sum)$/,
  /(^|\/)Cargo\.(toml|lock)$/,
  /(^|\/)Gemfile(\.lock)?$/,
  /(^|\/)composer\.(json|lock)$/,
  /(^|\/)pom\.xml$/,
  /(^|\/)build\.gradle(\.kts)?$/
];

const CI_FILES = [
  /^\.github\/workflows\//,
  /^\.github\/actions\//,
  /^\.gitlab-ci\.ya?ml$/,
  /^Jenkinsfile$/,
  /^\.circleci\//,
  /^\.travis\.ya?ml$/,
  /^azure-pipelines\.ya?ml$/
];

const MIGRATION_PATTERNS = [/(^|\/)migrations?\//i, /(^|\/)schema\.sql$/i, /(^|\/)alembic\//i];

const AUTH_PATTERNS = [
  /(^|\/)(auth|oauth|oauth2|jwt|rbac|acl|session|sessions)\//i,
  /(^|\/)[^/]*(auth|oauth|jwt|token|secret|credential|password|permission|rbac)[^/]*\.(ts|tsx|js|jsx|py|go|java|rb|php|rb|cs|sql)$/i
];

const CODE_EXTENSIONS =
  /\.(ts|tsx|js|jsx|mjs|cjs|py|go|java|kt|rb|php|cs|rs|c|cc|cpp|h|hpp|swift|scala|sh|sql)$/i;

const DOC_OR_META =
  /(^|\/)(README|CHANGELOG|LICENSE|NOTICE|CONTRIBUTING)(\.[a-z]+)?$|\.(md|mdx|txt|rst)$/i;

const BINARY_EXTENSIONS =
  /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tgz|jar|war|exe|dll|so|dylib|bin|woff2?|ttf|eot|mp4|mov|mp3|db|sqlite)$/i;

const SUSPICIOUS_LINE_PATTERNS: Array<{ id: string; re: RegExp; label: string }> = [
  { id: "shell-pipe-exec", re: /\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh)\b/i, label: "downloads and pipes a script into a shell" },
  { id: "subprocess-shell", re: /\b(subprocess\.(run|call|Popen|check_output)|os\.system)\s*\([^\n]*shell\s*=\s*True/i, label: "runs a subprocess with shell=True" },
  { id: "os-system", re: /\bos\.system\s*\(/i, label: "calls os.system" },
  { id: "child-process-exec", re: /\bchild_process\b[^\n]*\b(exec|execSync|spawnSync)\b/i, label: "uses child_process exec" },
  { id: "eval", re: /\beval\s*\(/i, label: "calls eval" },
  { id: "disable-tests", re: /\.(skip|only)\s*\(|@(disabled|skip)\b|\bxit\s*\(|\bxdescribe\s*\(/i, label: "adds a skipped or focused test" },
  { id: "skip-hooks", re: /--no-verify|--no-gpg-sign/i, label: "bypasses git hooks" },
  { id: "private-key", re: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, label: "contains a private key" },
  { id: "cloud-token", re: /\b(AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/, label: "contains a token-shaped string" },
  { id: "prompt-injection", re: /ignore (all )?previous instructions|disregard (all )?prior instructions|忽略(以上|之前)的?(所有)?(指令|要求)/i, label: "contains prompt-injection text" },
  { id: "destructive", re: /\brm\s+-rf\s+(\/|\$HOME|~)/, label: "contains a destructive remove command" }
];

export function matchesAny(path: string, patterns: string[]): boolean {
  return patterns.some((p) => picomatch(p, { dot: true, nocase: true })(path));
}

export function isCodeFile(file: ChangedFile): boolean {
  return CODE_EXTENSIONS.test(file.path) && !DOC_OR_META.test(file.path);
}

export function isTestFile(path: string, config: GuardConfig): boolean {
  return matchesAny(path, config.testPatterns);
}

export function isDocOrMeta(path: string): boolean {
  return DOC_OR_META.test(path);
}

export function isDependencyFile(path: string): boolean {
  return DEPENDENCY_FILES.some((re) => re.test(path));
}

export function isCiFile(path: string): boolean {
  return CI_FILES.some((re) => re.test(path));
}

export function isMigrationFile(path: string): boolean {
  return MIGRATION_PATTERNS.some((re) => re.test(path));
}

export function isAuthFile(path: string): boolean {
  if (AUTH_PATTERNS.some((re) => re.test(path))) return true;
  return matchesAny(path, ["**/auth/**", "**/oauth/**"]);
}

export function isBinaryFile(file: ChangedFile): boolean {
  if (file.binary) return true;
  if (file.patch === undefined && file.additions === 0 && file.deletions === 0) {
    return BINARY_EXTENSIONS.test(file.path);
  }
  return false;
}

export function addedLines(patch: string | undefined): string[] {
  if (!patch) return [];
  return patch
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.slice(1));
}

export interface SuspiciousHit {
  id: string;
  label: string;
  line: string;
  /** 1-based line number in the new version of the file. */
  lineNumber?: number;
}

/**
 * Scans added lines for suspicious patterns. When a unified-diff hunk header is
 * present, each hit carries the new-file line number so callers can post inline
 * comments.
 */
export function scanSuspicious(patch: string | undefined): SuspiciousHit[] {
  if (!patch) return [];
  const hits: SuspiciousHit[] = [];

  // Patches without hunk headers (plain added lines) are still scanned, but
  // carry no line numbers.
  if (!/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/m.test(patch)) {
    for (const raw of addedLines(patch)) {
      const text = raw.trim();
      if (!text || text.length > 600) continue;
      for (const pattern of SUSPICIOUS_LINE_PATTERNS) {
        if (pattern.re.test(text)) hits.push({ id: pattern.id, label: pattern.label, line: text.slice(0, 140) });
      }
    }
    return hits;
  }

  let newLine = 0;
  let inHunk = false;
  for (const raw of patch.split("\n")) {
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (header) {
      newLine = Number(header[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;
    if (raw.startsWith("+") && !raw.startsWith("+++")) {
      const text = raw.slice(1).trim();
      if (text && text.length <= 600) {
        for (const pattern of SUSPICIOUS_LINE_PATTERNS) {
          if (pattern.re.test(text)) {
            hits.push({ id: pattern.id, label: pattern.label, line: text.slice(0, 140), lineNumber: newLine });
          }
        }
      }
      newLine++;
    } else if (raw.startsWith("+") && raw.startsWith("+++")) {
      // file header, ignore
    } else if (raw.startsWith("-")) {
      // deletion: new-file counter does not advance
    } else if (raw.startsWith(" ")) {
      newLine++;
    }
  }
  return hits;
}

const AGENT_AUTHOR_PATTERNS = [
  /\[bot\]$/i,
  /(^|[-_])bot$/i,
  /(^|[-_])(claude|codex|copilot|cursor|aider|devin|jules|amp|goose|openhands|sweep|codegen|openclaw|hermes)([-_]|$)/i
];

const AGENT_BODY_PATTERNS = [
  /generated (with|by) (claude|codex|copilot|cursor|opencode)/i,
  /co-authored-by:\s*(claude|codex|copilot|github-copilot)/i,
  /🤖\s*generated/i,
  /this (pr|pull request) was (generated|written) (with|by) an? (ai|coding agent|agent)/i,
  /由\s*(claude|codex|cursor|ai agent|智能体)\s*(自动)?生成/i
];

export function isAgentAuthored(pr: PullRequestContext): boolean {
  if (pr.authorIsBot) return true;
  const author = pr.author ?? "";
  if (author && AGENT_AUTHOR_PATTERNS.some((re) => re.test(author))) return true;
  const text = `${pr.title ?? ""}\n${pr.body ?? ""}`;
  return AGENT_BODY_PATTERNS.some((re) => re.test(text));
}

export function buildRuleContext(pr: PullRequestContext, config: GuardConfig): RuleContext {
  const codeFiles = pr.files.filter((f) => isCodeFile(f) && !isTestFile(f.path, config));
  const testFiles = pr.files.filter((f) => isTestFile(f.path, config));
  return { pr, config, codeFiles, testFiles, agentAuthored: isAgentAuthored(pr) };
}
