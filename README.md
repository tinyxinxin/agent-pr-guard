# agent-pr-guard

**English** | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

**Risk-tiered, evidence-first guard for AI-generated pull requests.**

It reads a pull request's diff, scores risk with explainable rules, suggests a review order, and emits a reviewable evidence package — without calling a model, storing your source, or replacing your CI.

```
agent-pr-guard  risk 78/100 (HIGH)  decision=review

Reasons:
  +18  suspicious-content: Added lines contain suspicious pattern(s): calls eval [src/auth/session.ts]
  +16  auth-change: Changes auth/access-control code (src/auth/session.ts)
  +14  migration-change: Changes database migration or schema (db/migrations/001.sql)
  +14  sensitive-path: Touches 2 sensitive path(s) (db/migrations/001.sql, src/auth/session.ts)
  +16  missing-tests: Changes 2 code file(s) but no tests

Review order:
   1. src/auth/session.ts  [33]
   2. db/migrations/001.sql  [29]
```

## Why

- AI agents now open a large share of pull requests, while review queues and incidents grow faster than review capacity.
- Existing AI reviewers answer "what looks wrong?" with probabilistic prose. **agent-pr-guard answers "how carefully should this be reviewed, and what is the evidence?"** with deterministic, reproducible rules.
- It does not block by default. You opt into `blockOn` rules; everything else is a recommendation plus an artifact.

## What it does

- **Risk scoring (0–100) with reasons.** Sensitive paths, missing tests, large diffs, dependency/CI/migration changes, auth code, binaries, too many files, suspicious added lines.
- **Suggested review order, with per-file explanations.** Ranks files by risk so a human looks at `src/auth/session.ts` before a README, and `--explain` says which rule put each file there.
- **Evidence package.** A JSON document with the tool/rules version, the decision, the reasons, and a SHA-256 digest of the PR's shape (no file contents), shareable and reproducible.
- **Five framework rule packs.** `node`, `python`, `go`, `java`, `iac` add stack-specific sensitive paths and test patterns; enable with `packs: [node, python]`.
- **Optional model-assisted review (off by default).** `--llm` asks an OpenAI-compatible endpoint for a second opinion on high-risk PRs; the deterministic result always stands, and a failed model call is recorded in the evidence, never thrown.
- **GitHub App + CLI.** Same rules in both: run locally before pushing, or let the App comment on the PR and post a check run. The App reads `.agent-pr-guard.yml` from the repo and skips draft PRs.

## Quick start (CLI)

```bash
# from a repo checkout, against the last commit
npx agent-pr-guard check --range HEAD~1..HEAD

# per-file explanation of why each file is ranked where it is
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# write the evidence package and exit non-zero when review is recommended (2)
npx agent-pr-guard check --json --evidence guard-report.json

# optional: ask an OpenAI-compatible model for a second opinion on high-risk PRs
npx agent-pr-guard check --range HEAD~1..HEAD --llm

# write SARIF 2.1.0 for GitHub code scanning; --fail-on block lets review-only PRs pass
npx agent-pr-guard check --range HEAD~1..HEAD --sarif agent-pr-guard.sarif --fail-on block

# scaffold a config, or list the rules with their current weights
npx agent-pr-guard init
npx agent-pr-guard rules
```

Exit codes: `0` pass, `2` human review recommended, `3` blocked by a configured `blockOn` rule, `1` usage error. With `--fail-on block`, exit code `2` is suppressed and only a configured `blockOn` rule fails the run.

## GitHub Action

```yaml
name: agent-pr-guard
on: pull_request

permissions:
  contents: read
  security-events: write   # only needed for upload-sarif

jobs:
  guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: tinyxinxin/agent-pr-guard@main
        id: guard
        with:
          range: origin/${{ github.base_ref }}...HEAD
          fail-on: review
          sarif: agent-pr-guard.sarif
      - run: echo "decision=${{ steps.guard.outputs.decision }} score=${{ steps.guard.outputs.score }}"
      - uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: agent-pr-guard.sarif
```

Inputs: `range`, `config`, `fail-on` (`review` | `block`), `evidence`, `sarif`. Outputs: `decision`, `score`, `level`. To upload the SARIF report to code scanning, add `github/codeql-action/upload-sarif@v3` after this step (needs `permissions: security-events: write`).

## GitHub App

Add the App to a repository; it reacts to `pull_request` events (`opened`, `synchronize`, `reopened`, `ready_for_review`) and:

1. fetches the PR files,
2. runs the same rules,
3. posts/updates one comment containing the summary and the evidence JSON,
4. creates a completion check run (`success` / `neutral` / `failure`),
5. posts an inline review comment on each suspicious added line (up to 20 per PR; set `AGENT_PR_GUARD_INLINE_COMMENTS=false` to disable).

Required App permissions: **Pull requests: read & write** (inline comments), **Contents: read**, **Checks: write**, **Issues: write** (for the summary comment). Events: **Pull request**.

### Run it yourself

```bash
cd apps/github-app
cp .env.example .env   # fill GITHUB_APP_ID, GITHUB_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET, PORT
pnpm build
node dist/index.js
```

Expose port 3000 with a tunnel or a small host, and set the App's webhook URL to `https://<host>/webhook`. `GET /health` returns `{"ok":true}`.

## Configuration

Drop `.agent-pr-guard.yml` in the repo root. Everything is optional; defaults live in `packages/core/rules/default.yaml`.

```yaml
version: 1
thresholds:
  medium: 30
  high: 65
weights:
  missingTests: 16
  authCrypto: 16
  suspiciousContent: 18
largeDiffLines: 400
maxFiles: 30
sensitivePaths:
  - "**/auth/**"
  - "**/migrations/**"
blockOn: []        # e.g. [suspicious-content] to turn a warning into a hard block
packs: [node]      # framework packs: node, python, go, java, iac

# Optional model-assisted review. Disabled unless enabled: true (or --llm).
llm:
  enabled: false
  endpoint: https://api.openai.com/v1   # any OpenAI-compatible chat completions base URL
  model: gpt-4o-mini
  apiKeyEnv: AGENT_PR_GUARD_LLM_API_KEY  # the key itself stays in the environment
  minLevel: high                          # only run on PRs at or above this risk level
```

## Rules

| Rule id | Fires when |
|---|---|
| `suspicious-content` | Added lines match a pattern such as `curl … \| sh`, `eval(`, `os.system(`, skipped tests, private keys, token-shaped strings, prompt-injection text, `rm -rf /` |
| `auth-change` | Touches auth/access-control code |
| `migration-change` | Touches migrations or schema files |
| `sensitive-path` | Matches configured sensitive globs (`.env*`, `.github/workflows/**`, `infra/**`) |
| `missing-tests` | Changes code files but adds/modifies no test file |
| `ci-change` | Changes CI configuration |
| `dependency-change` | Changes a dependency manifest or lockfile |
| `large-diff` | More changed lines than `largeDiffLines` |
| `too-many-files` | More than `maxFiles` files |
| `binary-file` | Changes a binary file that cannot be diffed |

Risk is a triage estimate, not a correctness verdict. The default `blockOn` is empty: a human stays responsible for every merge decision.

### Rule packs

| Pack | Adds sensitive paths such as | Adds test patterns such as |
|---|---|---|
| `node` | `package.json`, lockfiles, `tsconfig*.json`, `vite.config.*` | `*.test.ts`, `*.spec.tsx`, `__tests__/**` |
| `python` | `pyproject.toml`, `requirements*.txt`, `alembic/**`, `settings.py`, `.env*` | `test_*.py`, `*_test.py`, `conftest.py` |
| `go` | `go.mod`, `go.sum`, `migrations/**`, `*.sql` | `*_test.go` |
| `java` | `pom.xml`, `build.gradle*`, `application*.yml`, `src/main/resources/**` | `src/test/**`, `*Test.java` |
| `iac` | `*.tf`, `*.tfvars`, `helm/**`, `k8s/**`, `Dockerfile*`, `.github/workflows/**` | `tests/**`, `*.test.ts`, `policy/**` |

Packs only add paths and test patterns; they never change weights or thresholds.

## Repository layout

```text
agent-pr-guard/
├── packages/
│   ├── core/        # rules, risk scoring, evidence, config loading
│   └── cli/         # `agent-pr-guard check` entry point
├── apps/
│   └── github-app/  # webhook server: comment + check run
├── .github/workflows/ci.yml
├── vitest.config.ts
└── pnpm-workspace.yaml
```

## Development

```bash
pnpm install
pnpm -r build       # build all packages
pnpm test           # vitest
pnpm -r typecheck
```

## License

Apache-2.0. See [LICENSE](LICENSE).
