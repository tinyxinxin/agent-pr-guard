<h1 align="center">agent-pr-guard</h1>

<p align="center">
  <strong>面向 AI 生成 Pull Request 的风险分级、证据优先守卫。</strong><br/>
  用可解释规则给每个 PR 打分、给出审查顺序，并输出可复核的证据包 —— 不调用模型、不存储源码、不替换你的 CI。
</p>

<p align="center">
  <a href="#quick-start"><strong>快速开始</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-action"><strong>GitHub Action</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-app"><strong>GitHub App</strong></a>
  &nbsp; · &nbsp;
  <a href="#configuration"><strong>配置</strong></a>
  &nbsp; · &nbsp;
  <a href="#rules"><strong>规则</strong></a>
</p>

<p align="center">
  <a href="https://github.com/tinyxinxin/agent-pr-guard/releases/latest"><img src="https://img.shields.io/github/v/release/tinyxinxin/agent-pr-guard?color=2f81f7" alt="最新版本"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="许可证"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard"><img src="https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg" alt="Node.js"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tinyxinxin/agent-pr-guard/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/stargazers"><img src="https://img.shields.io/github/stars/tinyxinxin/agent-pr-guard?color=yellow" alt="Stars"></a>
</p>

---

<p align="center">AI Agent 现在打开了很大比例的 Pull Request，而审查队列和事故的增长速度已经超过审查能力。agent-pr-guard 读取 diff、用确定性可复现的规则打出风险分、告诉你先看哪些文件，并写出一份可复核的证据包。</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a>
</p>

<p align="center">
  <img src="./docs/assets/guard-demo.png" alt="agent-pr-guard 终端输出" width="720">
</p>

## 主要功能

1. 🧮 **0–100 分风险评分并说明理由。** 十条确定性规则覆盖敏感路径、缺少测试、超大 diff、依赖/CI/迁移变更、鉴权代码、二进制文件、文件过多和可疑的新增行。
2. 🗂️ **建议审查顺序，逐文件解释。** `--explain` 说明每个文件为什么排在那个位置，让人类先看 `src/auth/session.ts` 而不是 README。
3. 🧾 **证据包。** 一份 JSON，包含工具/规则版本、决定、理由，以及 PR 形态的 SHA-256 摘要 —— 不含文件内容。
4. 🧩 **五个框架规则包。** `node`、`python`、`go`、`java`、`iac` 追加对应技术栈的敏感路径与测试匹配。
5. 🤖 **可选模型辅助复核。** 默认关闭；`--llm` 会让 OpenAI 兼容端点对高风险 PR 给出第二意见，确定性结果始终保留。
6. 🐙 **GitHub App + GitHub Action + CLI。** 处处同一套规则：推送前本地运行、在 CI 里卡住 PR，或让 App 评论、提交 check run 并逐行标出可疑新增。

## Quick Start

### CLI（npx）

```bash
# 在仓库检出目录中，针对上一次提交运行
npx agent-pr-guard check --range HEAD~1..HEAD

# 逐文件解释审查顺序
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# 写出证据包；当建议人工审查时以非零码退出（2）
npx agent-pr-guard check --json --evidence guard-report.json

# 输出 SARIF 2.1.0 给 GitHub code scanning；--fail-on block 让仅建议审查的 PR 通过
npx agent-pr-guard check --range HEAD~1..HEAD --sarif agent-pr-guard.sarif --fail-on block

# 生成起始配置，或列出规则与当前权重
npx agent-pr-guard init
npx agent-pr-guard rules
```

> [!NOTE]
> npm 包尚未发布。在此之前请从源码构建：`pnpm install && pnpm -r build`，然后运行 `node packages/cli/dist/bin.js check --range HEAD~1..HEAD`。

退出码：`0` 通过，`2` 建议人工审查，`3` 被已配置的 `blockOn` 规则阻断，`1` 用法错误。

### 从源码运行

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
  security-events: write   # 仅上传 SARIF 时需要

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

| 输入 | 默认值 | 说明 |
|---|---|---|
| `range` | `HEAD~1..HEAD` | 要分析的 Git 修订范围 |
| `config` | — | YAML 配置文件路径 |
| `fail-on` | `review` | 让步骤失败的最低决定：`review` 或 `block` |
| `evidence` | `agent-pr-guard-evidence.json` | 证据 JSON 的写出路径 |
| `sarif` | `agent-pr-guard.sarif` | SARIF 报告的写出路径 |

输出：`decision`、`score`、`level`。要上传 SARIF 到 code scanning，在此步骤后添加 `github/codeql-action/upload-sarif@v3`。

## GitHub App

把 App 添加到仓库后，它响应 `pull_request` 事件（`opened`、`synchronize`、`reopened`、`ready_for_review`）并：

1. 拉取 PR 的文件列表，
2. 运行同一套规则，
3. 发布/更新一条包含摘要和证据 JSON 的评论，
4. 创建一个完成态 check run（`success` / `neutral` / `failure`），
5. 对每条命中的可疑新增行发一条行内评论（每个 PR 最多 20 条；设置 `AGENT_PR_GUARD_INLINE_COMMENTS=false` 可关闭）。

所需 App 权限：**Pull requests: read & write**（行内评论）、**Contents: read**、**Checks: write**、**Issues: write**（摘要评论）。事件：**Pull request**。

### 自己运行

```bash
cd apps/github-app
cp .env.example .env   # 填入 GITHUB_APP_ID、GITHUB_PRIVATE_KEY、GITHUB_WEBHOOK_SECRET、PORT
pnpm build
node dist/index.js
```

或用 Docker：`docker compose -f apps/github-app/docker-compose.yml up -d --build`。用隧道或一台小主机暴露 3000 端口，并把 App 的 webhook URL 设为 `https://<host>/webhook`。`GET /health` 返回 `{"ok":true}`。

## Configuration

把 `.agent-pr-guard.yml` 放在仓库根目录。所有项都是可选的；默认值在 `packages/core/rules/default.yaml`。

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
blockOn: []        # 例如 [suspicious-content]，把警告升级为硬阻断
packs: [node]      # 框架规则包：node、python、go、java、iac

# 可选模型辅助复核。除非 enabled: true 或使用 --llm，否则关闭。
llm:
  enabled: false
  endpoint: https://api.openai.com/v1   # 任意 OpenAI 兼容的 chat completions 基址
  model: gpt-4o-mini
  apiKeyEnv: AGENT_PR_GUARD_LLM_API_KEY  # 密钥本身只留在环境变量里
  minLevel: high                          # 仅对该风险等级及以上的 PR 运行
```

## Rules

| 规则 id | 触发条件 |
|---|---|
| `suspicious-content` | 新增行匹配 `curl … \| sh`、`eval(`、`os.system(`、跳过的测试、私钥、令牌形态字符串、提示注入文本、`rm -rf /` 等模式 |
| `auth-change` | 改动了鉴权/访问控制代码 |
| `migration-change` | 改动了迁移或 schema 文件 |
| `sensitive-path` | 匹配已配置的敏感 glob（`.env*`、`.github/workflows/**`、`infra/**`） |
| `missing-tests` | 改了代码文件但没有新增/修改测试文件 |
| `ci-change` | 改动了 CI 配置 |
| `dependency-change` | 改动了依赖清单或锁文件 |
| `large-diff` | 变更行数超过 `largeDiffLines` |
| `too-many-files` | 变更文件数超过 `maxFiles` |
| `binary-file` | 改动了无法 diff 的二进制文件 |

风险分是分流估计，不是正确性结论。默认 `blockOn` 为空：每次合并的责任仍在人。

## 支持的规则包

| 规则包 | 追加的敏感路径（示例） | 追加的测试匹配（示例） |
|---|---|---|
| `node` | `package.json`、锁文件、`tsconfig*.json`、`vite.config.*` | `*.test.ts`、`*.spec.tsx`、`__tests__/**` |
| `python` | `pyproject.toml`、`requirements*.txt`、`alembic/**`、`settings.py`、`.env*` | `test_*.py`、`*_test.py`、`conftest.py` |
| `go` | `go.mod`、`go.sum`、`migrations/**`、`*.sql` | `*_test.go` |
| `java` | `pom.xml`、`build.gradle*`、`application*.yml`、`src/main/resources/**` | `src/test/**`、`*Test.java` |
| `iac` | `*.tf`、`*.tfvars`、`helm/**`、`k8s/**`、`Dockerfile*`、`.github/workflows/**` | `tests/**`、`*.test.ts`、`policy/**` |

规则包只追加路径与测试匹配，不改权重和阈值。

## 仓库结构

```text
agent-pr-guard/
├── packages/
│   ├── core/        # 规则、风险评分、证据、配置加载
│   └── cli/         # `agent-pr-guard check` 入口
├── apps/
│   └── github-app/  # webhook 服务：评论 + check run
├── .github/workflows/ci.yml
├── vitest.config.ts
└── pnpm-workspace.yaml
```

## ❤️ 参与贡献

欢迎提交 Issue 和 Pull Request！如果某个规则在某个 diff 上给出的分数你不认同，带上（脱敏后的）diff 和你期望的结果来开 Issue。

- 调整规则：`packages/core/src/rules.ts` + `packages/core/test/` 里的测试。
- 新增框架规则包：`packages/core/src/packs.ts`。
- 完整指南见 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 开发环境

```bash
pnpm install
pnpm -r build       # 构建所有包
pnpm test           # vitest
pnpm -r typecheck
```

## 🌍 社区

- [GitHub Issues](https://github.com/tinyxinxin/agent-pr-guard/issues) —— 缺陷、规则反馈、想法
- [GitHub Discussions](https://github.com/tinyxinxin/agent-pr-guard/discussions) —— 使用问题与展示

## ❤️ 特别感谢

感谢每一个在真实仓库上试用它、并告诉我分数哪里不对的人。

<a href="https://github.com/tinyxinxin/agent-pr-guard/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=tinyxinxin/agent-pr-guard&max=100&columns=10" alt="贡献者" />
</a>

## ⭐ Star History

> [!TIP]
> 如果这个项目帮到了你，或者你对它的未来感兴趣，请给个项目 Star。这是维护这个开源项目的动力。

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=tinyxinxin/agent-pr-guard&type=Date)](https://star-history.com/#tinyxinxin/agent-pr-guard&Date)

</div>

<div align="center">

_AI Agent 写得比人审得快 —— 这个工具不会拖慢它们，只会告诉你先看哪里。_

</div>

## 许可证

Apache-2.0。见 [LICENSE](LICENSE)。
