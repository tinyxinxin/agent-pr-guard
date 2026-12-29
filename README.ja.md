<h1 align="center">agent-pr-guard</h1>

<p align="center">
  <strong>AI が生成した Pull Request のための、リスク段階付けとエビデンス優先のガード。</strong><br/>
  説明可能なルールで各 PR を採点し、レビュー順序を提示し、検証可能なエビデンスパッケージを出力します — モデルは呼ばず、ソースは保存せず、CI も置き換えません。
</p>

<p align="center">
  <a href="#quick-start"><strong>クイックスタート</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-action"><strong>GitHub Action</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-app"><strong>GitHub App</strong></a>
  &nbsp; · &nbsp;
  <a href="#configuration"><strong>設定</strong></a>
  &nbsp; · &nbsp;
  <a href="#rules"><strong>ルール</strong></a>
</p>

<p align="center">
  <a href="https://github.com/tinyxinxin/agent-pr-guard/releases/latest"><img src="https://img.shields.io/github/v/release/tinyxinxin/agent-pr-guard?color=2f81f7" alt="最新リリース"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="ライセンス"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard"><img src="https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg" alt="Node.js"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tinyxinxin/agent-pr-guard/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/stargazers"><img src="https://img.shields.io/github/stars/tinyxinxin/agent-pr-guard?color=yellow" alt="スター数"></a>
</p>

---

<p align="center">AI エージェントは今や Pull Request の大きな割合を開いていますが、レビューキューとインシデントの増え方はレビュー能力を上回っています。agent-pr-guard は diff を読み、確定的で再現可能なルールでリスクを採点し、先に見るべきファイルを示し、検証可能なエビデンスパッケージを書き出します。</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a>
</p>

<p align="center">
  <img src="./docs/assets/guard-demo.png" alt="agent-pr-guard のターミナル出力" width="720">
</p>

## 主な機能

1. 🧮 **理由付きのリスクスコア（0–100）。** 10 本の決定論的ルールが、機密パス、テスト欠落、大きな diff、依存関係/CI/マイグレーション変更、認証コード、バイナリ、大量ファイル、疑わしい追加行をカバーします。
2. 🗂️ **レビュー順序の提案とファイル別の説明。** `--explain` が各ファイルがその位置に来た理由を示します。README より先に `src/auth/session.ts` を見るよう促します。
3. 🧾 **エビデンスパッケージ。** ツール/ルールバージョン、判定、理由、PR の形の SHA-256 ダイジェストを含む JSON。ファイル内容は含みません。
4. 🧩 **5 つのフレームワーク別ルールパック。** `node`、`python`、`go`、`java`、`iac` がスタック固有の機密パスとテストパターンを追加。
5. 🤖 **オプションのモデル支援レビュー。** 既定で無効。`--llm` は OpenAI 互換エンドポイントに高リスク PR のセカンドオピニオンを求めます。決定論的な結果は常に残ります。
6. 🐙 **GitHub App + GitHub Action + CLI。** どこでも同じルール：プッシュ前にローカルで実行、CI で PR をゲート、または App にコメント・check run・疑わしい追加行のインライン指摘をさせます。

## Quick Start

### CLI（npx）

```bash
# リポジトリのチェックアウトで、直前のコミットに対して実行
npx agent-pr-guard check --range HEAD~1..HEAD

# ファイル別の説明
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# エビデンスパッケージを書き出し、人手レビュー推奨時は非ゼロで終了（2）
npx agent-pr-guard check --json --evidence guard-report.json

# GitHub code scanning 用に SARIF 2.1.0 を出力。--fail-on block でレビュー推奨のみの PR は通過
npx agent-pr-guard check --range HEAD~1..HEAD --sarif agent-pr-guard.sarif --fail-on block

# 設定ファイルを生成、またはルールと現在の重みを表示
npx agent-pr-guard init
npx agent-pr-guard rules
```

> [!NOTE]
> npm パッケージはまだ公開されていません。それまではソースからビルドしてください：`pnpm install && pnpm -r build`、次に `node packages/cli/dist/bin.js check --range HEAD~1..HEAD`。

終了コード：`0` 通過、`2` 人手レビュー推奨、`3` 設定した `blockOn` ルールでブロック、`1` 使い方エラー。

### ソースから実行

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
  security-events: write   # upload-sarif にのみ必要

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

| 入力 | 既定値 | 説明 |
|---|---|---|
| `range` | `HEAD~1..HEAD` | 分析する Git のリビジョン範囲 |
| `config` | — | YAML 設定ファイルのパス |
| `fail-on` | `review` | ステップを失敗させる最低の判定：`review` または `block` |
| `evidence` | `agent-pr-guard-evidence.json` | エビデンス JSON の出力先 |
| `sarif` | `agent-pr-guard.sarif` | SARIF レポートの出力先 |

出力：`decision`、`score`、`level`。SARIF を code scanning にアップロードするには、このステップの後に `github/codeql-action/upload-sarif@v3` を追加します。

## GitHub App

App をリポジトリに追加すると、`pull_request` イベント（`opened`、`synchronize`、`reopened`、`ready_for_review`）に反応し：

1. PR のファイル一覧を取得、
2. 同じルールを実行、
3. 要約とエビデンス JSON を含むコメントを投稿/更新、
4. 完了状態の check run（`success` / `neutral` / `failure`）を作成、
5. 疑わしい追加行ごとにインラインコメントを投稿（PR あたり最大 20 件、`AGENT_PR_GUARD_INLINE_COMMENTS=false` で無効化）。

必要な App 権限：**Pull requests: read & write**（インラインコメント）、**Contents: read**、**Checks: write**、**Issues: write**（コメント用）。イベント：**Pull request**。

### 自分で動かす

```bash
cd apps/github-app
cp .env.example .env   # GITHUB_APP_ID, GITHUB_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET, PORT を入力
pnpm build
node dist/index.js
```

または Docker で：`docker compose -f apps/github-app/docker-compose.yml up -d --build`。トンネルまたは小さなホストでポート 3000 を公開し、App の webhook URL を `https://<host>/webhook` にします。`GET /health` は `{"ok":true}` を返します。

## Configuration

リポジトリルートに `.agent-pr-guard.yml` を置きます。すべて任意で、既定値は `packages/core/rules/default.yaml` にあります。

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
blockOn: []        # 例: [suspicious-content] で警告をハードブロックに昇格
packs: [node]      # フレームワークパック: node, python, go, java, iac

# オプションのモデル支援レビュー。enabled: true または --llm で有効。
llm:
  enabled: false
  endpoint: https://api.openai.com/v1   # OpenAI 互換の chat completions ベース URL
  model: gpt-4o-mini
  apiKeyEnv: AGENT_PR_GUARD_LLM_API_KEY  # キー自体は環境変数のまま
  minLevel: high                          # このリスクレベル以上のみ実行
```

## Rules

| ルール id | 発火条件 |
|---|---|
| `suspicious-content` | 追加行が `curl … \| sh`、`eval(`、`os.system(`、スキップされたテスト、秘密鍵、トークン形式の文字列、プロンプトインジェクション文字列、`rm -rf /` などに一致 |
| `auth-change` | 認証/アクセス制御コードを変更 |
| `migration-change` | マイグレーションまたはスキーマファイルを変更 |
| `sensitive-path` | 設定した機密 glob（`.env*`、`.github/workflows/**`、`infra/**`）に一致 |
| `missing-tests` | コードファイルを変更したがテストファイルを追加/変更していない |
| `ci-change` | CI 設定を変更 |
| `dependency-change` | 依存関係のマニフェストまたはロックファイルを変更 |
| `large-diff` | 変更行数が `largeDiffLines` を超過 |
| `too-many-files` | 変更ファイル数が `maxFiles` を超過 |
| `binary-file` | diff できないバイナリファイルを変更 |

リスクはトリアージの推定であり、正しさの判定ではありません。既定の `blockOn` は空で、マージの責任は常に人間にあります。

## 対応ルールパック

| パック | 追加される機密パス（例） | 追加されるテストパターン（例） |
|---|---|---|
| `node` | `package.json`、ロックファイル、`tsconfig*.json`、`vite.config.*` | `*.test.ts`、`*.spec.tsx`、`__tests__/**` |
| `python` | `pyproject.toml`、`requirements*.txt`、`alembic/**`、`settings.py`、`.env*` | `test_*.py`、`*_test.py`、`conftest.py` |
| `go` | `go.mod`、`go.sum`、`migrations/**`、`*.sql` | `*_test.go` |
| `java` | `pom.xml`、`build.gradle*`、`application*.yml`、`src/main/resources/**` | `src/test/**`、`*Test.java` |
| `iac` | `*.tf`、`*.tfvars`、`helm/**`、`k8s/**`、`Dockerfile*`、`.github/workflows/**` | `tests/**`、`*.test.ts`、`policy/**` |

パックはパスとテストパターンのみを追加し、重みや閾値は変更しません。

## リポジトリ構成

```text
agent-pr-guard/
├── packages/
│   ├── core/        # ルール、リスク採点、エビデンス、設定読み込み
│   └── cli/         # `agent-pr-guard check` エントリポイント
├── apps/
│   └── github-app/  # webhook サーバー: コメント + check run
├── .github/workflows/ci.yml
├── vitest.config.ts
└── pnpm-workspace.yaml
```

## ❤️ コントリビュート

Issue と Pull Request はいつでも歓迎です！ルールが diff に対して出したスコアに納得いかない場合は、（匿名化した）diff と期待した結果と共に Issue を開いてください。

- ルールを調整：`packages/core/src/rules.ts` と `packages/core/test/` のテスト。
- フレームワークパックを追加：`packages/core/src/packs.ts`。
- 詳しくは [CONTRIBUTING.md](CONTRIBUTING.md) を参照。

### 開発環境

```bash
pnpm install
pnpm -r build       # すべてのパッケージをビルド
pnpm test           # vitest
pnpm -r typecheck
```

## 🌍 コミュニティ

- [GitHub Issues](https://github.com/tinyxinxin/agent-pr-guard/issues) — バグ、ルールのフィードバック、アイデア
- [GitHub Discussions](https://github.com/tinyxinxin/agent-pr-guard/discussions) — 使い方の質問と事例

## ❤️ 謝辞

実際のリポジトリで試して、スコアがどこで間違っているかを教えてくれたすべての人に感謝します。

<a href="https://github.com/tinyxinxin/agent-pr-guard/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=tinyxinxin/agent-pr-guard&max=100&columns=10" alt="コントリビューター" />
</a>

## ⭐ Star History

> [!TIP]
> このプロジェクトが役に立った、あるいは今後の発展に興味があれば、ぜひ Star をお願いします。それがこのオープンソースプロジェクトを維持する力になります。

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=tinyxinxin/agent-pr-guard&type=Date)](https://star-history.com/#tinyxinxin/agent-pr-guard&Date)

</div>

<div align="center">

_AI エージェントは人がレビューできるより速く書く — このツールはそれを遅くせず、どこから見るべきかを教えるだけです。_

</div>

## ライセンス

Apache-2.0。[LICENSE](LICENSE) を参照。
