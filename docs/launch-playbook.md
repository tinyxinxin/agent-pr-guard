# Launch Playbook (Show HN / Reddit / 中文社区)

Goal: 20 real installs in the first two weeks, 5 honest feedback threads. No marketing language, no fake stars.

## The one-line pitch

> AI agents now open a large share of PRs. I built a small open-source tool that scores each PR for review risk, suggests a review order, and writes an evidence file — deterministic rules, no model calls, no code leaves your machine.

---

## Show HN draft

**Title:** Show HN: Agent PR Guard – risk-tiered review for AI-generated pull requests

**Body:**

I kept seeing the same failure mode: coding agents open a bunch of PRs, review queues grow, and a big diff touching `migrations/` and `auth/` looks exactly as urgent as a README typo.

agent-pr-guard is a small CLI + GitHub App that gives each PR a 0–100 risk score with reasons (sensitive paths, missing tests, dependency/CI/migration changes, suspicious added lines like `curl … | sh` or `eval(`), suggests a review order, and emits a JSON evidence package with a digest of the change shape.

Design choices I'd love to be talked out of:
- No LLM in v0.1. It's deterministic and reproducible; you can disagree with a rule, not with a temperature setting.
- It does not block by default. `blockOn` is opt-in per repo.
- Evidence stores paths/line counts/reasons and a digest — not file contents.
- 19 tests, TypeScript, Apache-2.0, no telemetry.

What I'm unsure about: whether "missing tests + sensitive paths" really predicts where humans should look, or whether it just nags about every docs PR. If you have an afternoon, run `npx agent-pr-guard check --range HEAD~1..HEAD` on a repo you care about and tell me where the score is wrong.

GitHub: <repo link>

---

## Reddit r/devops / r/ExperiencedDevs (short)

**Title:** Would a deterministic "review risk" score help with agent PRs?

I'm a solo dev who got tired of agent PRs burying the one change that touches auth. Built a tool that only does triage — not review: risk score with reasons, suggested review order, evidence JSON. No model calls, no blocking by default. I'm not sure whether this is useful to anyone but me, so I'd rather get it wrong in public: <link>. What would make you close the tab?

---

## 中文社区（V2EX / 少数派 / 掘金）

**标题：** 做了个 Agent PR 风险分级小工具，不调模型、默认不拦，想听听吐槽

写 coding agent 之后，评审队列里最大的问题不是「没人审」，而是「不知道先看哪个」：一个改了 `auth/` 和迁移脚本、又没带测试的 PR，看起来和 README 改一行一样。我做了个 CLI + GitHub App：给 PR 打 0–100 风险分并给出理由、建议审查顺序、输出可复验的 JSON 证据。

- v0.1 不调用任何模型，纯规则，可复现；
- 默认不阻断，`blockOn` 按仓库自行开启；
- 证据只存路径、行数和理由，不存源码。

想求真实反馈：缺测试 + 敏感路径这套规则，对你们团队的 PR 有没有意义？有没有哪类 diff 它总是误报？<link>

---

## Posting rules

- No "star for star", no vote rings, no fake screenshots.
- Always name what the tool does *not* do.
- Reply to every comment in the first 48 hours, even negative ones.
- Put a "known limitations" section in the README before posting (already there: risk is a triage estimate).
