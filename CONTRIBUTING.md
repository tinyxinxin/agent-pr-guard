# Contributing

Thanks for taking a look. This is a small, opinionated project — the fastest way to help is to try it on a real repository and tell us where the risk rules are wrong.

## Good first contributions

- **Rule tuning.** Open an issue with a real (anonymized) diff where the score felt wrong, the rule that fired, and what you expected.
- **New suspicious-line pattern.** Add it to `SUSPICIOUS_LINE_PATTERNS` in `packages/core/src/rules.ts` with a test in `packages/core/test/guard.test.ts`.
- **Framework rule packs.** Default `sensitivePaths` / `testPatterns` for a stack (Python, Go, Java, IaC).

## Development

```bash
pnpm install
pnpm -r build
pnpm test
pnpm -r typecheck
```

## Pull requests

- Keep changes focused; one concern per PR.
- Add or update a test for any rule change.
- Run `pnpm test` and `pnpm -r typecheck` before opening the PR.
- Be explicit about risk: if a change makes blocking easier, say so.

## Security

Found a problem in the tool itself (e.g. a way to get a malicious diff marked low risk)? Open a private security advisory rather than a public issue.
