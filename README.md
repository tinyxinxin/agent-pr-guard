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
- **Suggested review order.** Ranks files by risk so a human looks at `src/auth/session.ts` before a README.
- **Evidence package.** A JSON document with the tool/rules version, the decision, the reasons, and a SHA-256 digest of the PR's shape (no file contents), shareable and reproducible.
- **GitHub App + CLI.** Same rules in both: run locally before pushing, or let the App comment on the PR and post a check run.

## Quick start (CLI)

```bash
# from a repo checkout, against the last commit
npx agent-pr-guard check --range HEAD~1..HEAD

# write the evidence package and exit non-zero when review is recommended (2)
npx agent-pr-guard check --json --evidence guard-report.json
```

Exit codes: `0` pass, `2` human review recommended, `3` blocked by a configured `blockOn` rule, `1` usage error.

## GitHub App

Add the App to a repository; it reacts to `pull_request` events (`opened`, `synchronize`, `reopened`, `ready_for_review`) and:

1. fetches the PR files,
2. runs the same rules,
3. posts/updates one comment containing the summary and the evidence JSON,
4. creates a completion check run (`success` / `neutral` / `failure`).

Required App permissions: **Pull requests: read**, **Contents: read**, **Checks: write**, **Issues: write** (for the comment). Events: **Pull request**.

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
