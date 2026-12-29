# agent-pr-guard

[English](README.md) | **简体中文** | [日本語](README.ja.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

**面向 AI 生成 Pull Request 的风险分级、证据优先守卫工具。**

它读取 PR 的 diff，用可解释的规则打出风险分，给出审查顺序，并输出一份可复核的证据包——不调用模型、不存储源码、不替换你的 CI。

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

## 为什么

- AI Agent 现在打开了相当大比例的 PR，而审查队列和事故的增长速度已经超过审查能力。
- 现有 AI 审查器用概率化的文字回答“哪里看起来有问题”；**agent-pr-guard 回答的是“这个 PR 应该多仔细地审、证据是什么”**，用的是确定性、可复现的规则。
- 默认不阻断。你可以自行开启 `blockOn` 规则；其余情况只给出建议和一份产物。

## 它做什么

- **0–100 分风险评分，并说明理由。** 敏感路径、缺少测试、超大 diff、依赖/CI/迁移变更、鉴权代码、二进制文件、文件过多、可疑的新增行。
- **建议审查顺序。** 按风险给文件排序，让人类先看 `src/auth/session.ts`，而不是 README。
- **证据包。** 一份 JSON，包含工具/规则版本、决定、理由，以及 PR 形态的 SHA-256 摘要（不含文件内容），可分享、可复现。
- **GitHub App + CLI。** 两者用同一套规则：推送前在本地跑，或让 App 在 PR 上评论并提交 check run。

## 快速开始（CLI）

```bash
# 在仓库检出目录中，针对上一次提交运行
npx agent-pr-guard check --range HEAD~1..HEAD

# 写出证据包；当建议人工审查时以非零码退出（2）
npx agent-pr-guard check --json --evidence guard-report.json
```

退出码：`0` 通过，`2` 建议人工审查，`3` 被已配置的 `blockOn` 规则阻断，`1` 用法错误。

## GitHub App

把 App 添加到仓库后，它响应 `pull_request` 事件（`opened`、`synchronize`、`reopened`、`ready_for_review`）并：

1. 拉取 PR 的文件列表，
2. 运行同一套规则，
3. 发布/更新一条包含摘要和证据 JSON 的评论，
4. 创建一个完成态 check run（`success` / `neutral` / `failure`）。

所需 App 权限：**Pull requests: read**、**Contents: read**、**Checks: write**、**Issues: write**（用于评论）。事件：**Pull request**。

### 自己运行

```bash
cd apps/github-app
cp .env.example .env   # 填入 GITHUB_APP_ID、GITHUB_PRIVATE_KEY、GITHUB_WEBHOOK_SECRET、PORT
pnpm build
node dist/index.js
```

用隧道或一台小主机暴露 3000 端口，并把 App 的 webhook URL 设为 `https://<host>/webhook`。`GET /health` 返回 `{"ok":true}`。

## 配置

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
```

## 规则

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

## 开发

```bash
pnpm install
pnpm -r build       # 构建所有包
pnpm test           # vitest
pnpm -r typecheck
```

## 许可证

Apache-2.0。见 [LICENSE](LICENSE)。
