<h1 align="center">agent-pr-guard</h1>

<p align="center">
  <strong>Risk-tiered, evidence-first guard for AI-generated pull requests.</strong><br/>
  Score every PR with explainable rules, get a review order, and emit an evidence package — no model calls, no stored source, no CI replacement.
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick Start</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-action"><strong>GitHub Action</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-app"><strong>GitHub App</strong></a>
  &nbsp; · &nbsp;
  <a href="#configuration"><strong>Configuration</strong></a>
  &nbsp; · &nbsp;
  <a href="#rules"><strong>Rules</strong></a>
</p>

<p align="center">
  <a href="https://github.com/tinyxinxin/agent-pr-guard/releases/latest"><img src="https://img.shields.io/github/v/release/tinyxinxin/agent-pr-guard?color=2f81f7" alt="Latest release"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="License"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard"><img src="https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg" alt="Node.js"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tinyxinxin/agent-pr-guard/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/stargazers"><img src="https://img.shields.io/github/stars/tinyxinxin/agent-pr-guard?color=yellow" alt="Stars"></a>
</p>

---

<p align="center">AI agents now open a large share of pull requests, while review queues and incidents grow faster than review capacity. agent-pr-guard reads a diff, scores risk with deterministic, reproducible rules, suggests what to review first, and writes a reviewable evidence package.</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a>
</p>

<p align="center">
  <img src="./docs/assets/guard-demo.png" alt="agent-pr-guard terminal output" width="720">
</p>

## Key Features

1. 🧮 **Risk scoring (0–100) with reasons.** Ten deterministic rules cover sensitive paths, missing tests, large diffs, dependency/CI/migration changes, auth code, binaries, too many files and suspicious added lines.
2. 🗂️ **Suggested review order, with per-file explanations.** `--explain` says which rule put each file where it is, so a human looks at `src/auth/session.ts` before a README.
3. 🧾 **Evidence package.** A JSON document with the tool/rules version, the decision, the reasons and a SHA-256 digest of the PR's shape — no file contents.
4. 🧩 **Five framework rule packs.** `node`, `python`, `go`, `java`, `iac` add stack-specific sensitive paths and test patterns.
5. 🤖 **Optional model-assisted review.** Off by default; `--llm` asks an OpenAI-compatible endpoint for a second opinion on high-risk PRs. The deterministic result always stands.
6. 🐙 **GitHub App + GitHub Action + CLI.** Same rules everywhere: run locally before pushing, gate a PR in CI, or let the App comment, post a check run and flag suspicious lines inline.

## Quick Start

### CLI (npx)

```bash
# from a repo checkout, against the last commit
npx agent-pr-guard check --range HEAD~1..HEAD

# per-file explanation of why each file is ranked where it is
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# write the evidence package and exit non-zero when review is recommended (2)
npx agent-pr-guard check --json --evidence guard-report.json

# write SARIF 2.1.0 for GitHub code scanning; --fail-on block lets review-only PRs pass
npx agent-pr-guard check --range HEAD~1..HEAD --sarif agent-pr-guard.sarif --fail-on block

# scaffold a config, or list the rules with their current weights
npx agent-pr-guard init
npx agent-pr-guard rules
```

> [!NOTE]
> The npm package is not published yet. Until then, build from source: `pnpm install && pnpm -r build`, then run `node packages/cli/dist/bin.js check --range HEAD~1..HEAD`.

Exit codes: `0` pass, `2` human review recommended, `3` blocked by a configured `blockOn` rule, `1` usage error.

### From source

```bash
git clone https://github.com/tinyxinxin/agent-pr-guard
cd agent-pr-guard
pnpm install
pnpm -r build
node packages/cli/dist/bin.js check --range HEAD~1..HEAD
```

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

| Input | Default | Description |
|---|---|---|
| `range` | `HEAD~1..HEAD` | Git revision range to analyze |
| `config` | — | Path to the YAML config file |
| `fail-on` | `review` | Lowest decision that fails the step: `review` or `block` |
| `evidence` | `agent-pr-guard-evidence.json` | Where to write the evidence JSON |
| `sarif` | `agent-pr-guard.sarif` | Where to write the SARIF report |

Outputs: `decision`, `score`, `level`. To upload SARIF to code scanning, add `github/codeql-action/upload-sarif@v3` after this step.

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

Or with Docker: `docker compose -f apps/github-app/docker-compose.yml up -d --build`. Expose port 3000 with a tunnel or a small host, and set the App's webhook URL to `https://<host>/webhook`. `GET /health` returns `{"ok":true}`.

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

## Supported rule packs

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

## ❤️ Contributing

Issues and Pull Requests are always welcome! If a rule fires on a diff where you disagree with the score, open an issue with the (anonymized) diff and what you expected.

- Tune a rule: `packages/core/src/rules.ts` + a test in `packages/core/test/`.
- Add a framework pack: `packages/core/src/packs.ts`.
- See [CONTRIBUTING.md](CONTRIBUTING.md) for the full guide.

### Development Environment

```bash
pnpm install
pnpm -r build       # build all packages
pnpm test           # vitest
pnpm -r typecheck
```

## 🌍 Community

- [GitHub Issues](https://github.com/tinyxinxin/agent-pr-guard/issues) — bugs, rule feedback, ideas
- [GitHub Discussions](https://github.com/tinyxinxin/agent-pr-guard/discussions) — usage questions and showcases

## ❤️ Special Thanks

Thanks to everyone who tries it on a real repository and tells me where the score is wrong.

<a href="https://github.com/tinyxinxin/agent-pr-guard/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=tinyxinxin/agent-pr-guard&max=100&columns=10" alt="Contributors" />
</a>

## ⭐ Star History

> [!TIP]
> If this project helped you or you're interested in its future, please give it a Star. It's the driving force behind maintaining this open-source project.

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=tinyxinxin/agent-pr-guard&type=Date)](https://star-history.com/#tinyxinxin/agent-pr-guard&Date)

</div>

<div align="center">

_AI agents write faster than humans can review — this tool does not slow them down, it tells you where to look first._

</div>

## License

Apache-2.0. See [LICENSE](LICENSE).
