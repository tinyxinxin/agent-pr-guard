# agent-pr-guard

[English](README.md) | [简体中文](README.zh-CN.md) | **日本語** | [Deutsch](README.de.md) | [Français](README.fr.md)

**AI が生成した Pull Request のための、リスク段階付けとエビデンス優先のガード。**

Pull Request の diff を読み、説明可能なルールでリスクを採点し、レビュー順序を提案し、検証可能なエビデンスパッケージを出力します——モデルは呼ばず、ソースは保存せず、CI も置き換えません。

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

## なぜ

- AI エージェントが開く Pull Request の割合は大きく増え、レビューキューとインシデントの増え方はレビュー能力を上回っています。
- 既存の AI レビューアは「どこが怪しいか」を確率的な文章で答えます。**agent-pr-guard が答えるのは「この PR をどれだけ慎重にレビューすべきか、その根拠は何か」**——確定的で再現可能なルールで。
- デフォルトではブロックしません。`blockOn` ルールを自分で有効にします。それ以外は提案と成果物のみです。

## 何をするか

- **理由付きのリスクスコア（0–100）。** 機密パス、テスト欠落、大きな diff、依存関係/CI/マイグレーション変更、認証コード、バイナリ、大量ファイル、疑わしい追加行。
- **レビュー順序の提案とファイル別の説明。** リスク順にファイルを並べ、`--explain` が各ファイルがその位置に来た理由を示します。
- **エビデンスパッケージ。** ツール/ルールのバージョン、判定、理由、PR の形の SHA-256 ダイジェスト（ファイル内容は含まない）を含む JSON。共有・再現可能。
- **5 つのフレームワーク別ルールパック。** `node`、`python`、`go`、`java`、`iac` がスタック固有の機密パスとテストパターンを追加。`packs: [node, python]` で有効化。
- **オプションのモデル支援レビュー（既定で無効）。** `--llm` は OpenAI 互換エンドポイントに高リスク PR のセカンドオピニオンを求めます。決定論的な結果は常に残り、失敗はエビデンスに記録されます。
- **GitHub App + CLI。** 同じルールを使い、プッシュ前にローカルで実行するか、App に PR へコメントさせ check run を投稿させます。App はリポジトリの `.agent-pr-guard.yml` を読み、draft PR をスキップします。

## クイックスタート（CLI）

```bash
# リポジトリのチェックアウトで、直前のコミットに対して実行
npx agent-pr-guard check --range HEAD~1..HEAD

# ファイル別の説明
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# エビデンスパッケージを書き出し、人手レビュー推奨時は非ゼロで終了（2）
npx agent-pr-guard check --json --evidence guard-report.json

# 任意: 高リスク PR に対して OpenAI 互換モデルへセカンドオピニオンを依頼
npx agent-pr-guard check --range HEAD~1..HEAD --llm
```

終了コード：`0` 通過、`2` 人手レビュー推奨、`3` 設定した `blockOn` ルールでブロック、`1` 使い方エラー。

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

トンネルまたは小さなホストでポート 3000 を公開し、App の webhook URL を `https://<host>/webhook` にします。`GET /health` は `{"ok":true}` を返します。

## 設定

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

## ルール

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

### ルールパック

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

## 開発

```bash
pnpm install
pnpm -r build       # すべてのパッケージをビルド
pnpm test           # vitest
pnpm -r typecheck
```

## ライセンス

Apache-2.0。[LICENSE](LICENSE) を参照。
