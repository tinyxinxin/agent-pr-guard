# Security

agent-pr-guard runs on pull-request diffs, which are attacker-controlled input in the threat model of any review tool.

## Reporting

Open a GitHub security advisory (Repository → Security → Report a vulnerability) for anything that could cause a wrong "pass" decision, a crash on crafted input, or exposure of repository data. Do not open a public issue for those.

## Design notes

- The tool never sends source code anywhere; there is no telemetry and no model call in v0.1.
- Evidence packages contain paths, line counts, reasons and a digest — not file contents. Review them before sharing.
- The GitHub App requests the minimum scopes it needs and stores no repository content.
- Default policy is non-blocking; `blockOn` is opt-in per repository.
