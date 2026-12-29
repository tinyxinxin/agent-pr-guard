# Changelog

## [0.4.0] - 2026-12-29

### Added
- **`agent-pr-guard init`** — writes a starter `.agent-pr-guard.yml` (`--force` to overwrite).
- **`agent-pr-guard rules`** — prints the rule catalogue (id, weight, severity, description) for the current config.
- **`--sarif <file>`** — writes a SARIF 2.1.0 report for GitHub code scanning; rule metadata comes from `RULE_META`.
- **`--fail-on <review|block>`** — `block` lets CI pass even when human review is recommended.
- **GitHub Action** (`action.yml` + `action/action.cjs`): runs `check`, writes evidence + SARIF, exposes `decision`, `score`, `level` outputs; builds its own workspace if `dist` is absent.

### Changed
- Tool version `0.4.0`, rules version `default-2026-12+build4`.
- Exported `RULE_META`, `ruleWeight`, `toSarif` from `@agent-pr-guard/core`.
- Tests: 47 (added SARIF + rule metadata tests).

## [0.3.0] - 2026-12-29

### Added
- **Inline review comments** — the GitHub App now posts a review comment on each added line that matches a suspicious pattern (exact new-file line number from the unified-diff hunk), deduplicated per line, capped at 20 per PR. Controlled by `AGENT_PR_GUARD_INLINE_COMMENTS` (default on).
- **`SuspiciousHit.lineNumber`** — `scanSuspicious` reports the 1-based new-file line number when the patch has hunk headers; plain added-line patches are still scanned but carry no line number.
- **Packages** — `@agent-pr-guard/github-app`: `Dockerfile`, `docker-compose.yml`, `.dockerignore`.
- **npm publish script** — `scripts/publish-npm.ps1` (dry-run by default; `-Publish` publishes `@agent-pr-guard/core` then `agent-pr-guard`).
- **Tests** — GitHub App renderer and inline-comment conversion (5), suspicious-scan line numbers (4).

### Changed
- Tool version `0.3.0`, rules version `default-2026-12+build3`.
- `scanSuspicious` no longer scans deleted or context lines when hunk headers are present; patches without hunk headers still scan all added lines for backward compatibility.

## [0.2.0] - 2026-12-29

### Added
- **Framework rule packs** — `node`, `python`, `go`, `java`, `iac`; enable with `packs: [...]` in `.agent-pr-guard.yml`. Packs only add sensitive paths and test patterns.
- **`--explain`** — per-file explanation of the review order (which rule matched each file and its priority).
- **`fileExplanations`** in the risk result and evidence package.
- **Optional model-assisted review** — `llm` config + `--llm` flag; OpenAI-compatible endpoint, off by default, skipped below `minLevel`, failures recorded in evidence instead of thrown.
- **GitHub App** now reads `.agent-pr-guard.yml` from the repository (falling back to defaults) and skips draft PRs.

### Changed
- Evidence package gains an optional `llmReview` field; `schemaVersion` stays `1.0` (additive).
- Tool version `0.2.0`, rules version `default-2026-12+build2`.
- README updated in all five languages.

## [0.1.0] - 2026-12-29

- Initial public release: risk scoring (0–100) with reasons, suggested review order, evidence package with input digest, CLI (`check`), GitHub App (comment + check run), YAML configuration, 19 unit tests.
