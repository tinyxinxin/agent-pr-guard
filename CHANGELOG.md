# Changelog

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
