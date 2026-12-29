<h1 align="center">agent-pr-guard</h1>

<p align="center">
  <strong>Risikobasierte, evidenzorientierte Absicherung für KI-generierte Pull Requests.</strong><br/>
  Bewertet jeden PR mit erklärbaren Regeln, schlägt eine Review-Reihenfolge vor und liefert ein prüfbares Evidenzpaket — ohne Modellaufrufe, ohne gespeicherten Quellcode, ohne CI-Ersatz.
</p>

<p align="center">
  <a href="#quick-start"><strong>Schnellstart</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-action"><strong>GitHub Action</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-app"><strong>GitHub App</strong></a>
  &nbsp; · &nbsp;
  <a href="#configuration"><strong>Konfiguration</strong></a>
  &nbsp; · &nbsp;
  <a href="#rules"><strong>Regeln</strong></a>
</p>

<p align="center">
  <a href="https://github.com/tinyxinxin/agent-pr-guard/releases/latest"><img src="https://img.shields.io/github/v/release/tinyxinxin/agent-pr-guard?color=2f81f7" alt="Neueste Version"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Lizenz"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard"><img src="https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg" alt="Node.js"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tinyxinxin/agent-pr-guard/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/stargazers"><img src="https://img.shields.io/github/stars/tinyxinxin/agent-pr-guard?color=yellow" alt="Stars"></a>
</p>

---

<p align="center">KI-Agenten öffnen inzwischen einen großen Anteil der Pull Requests, während Review-Warteschlangen und Vorfälle schneller wachsen als die Review-Kapazität. agent-pr-guard liest einen Diff, bewertet das Risiko mit deterministischen, reproduzierbaren Regeln, zeigt, was zuerst zu prüfen ist, und schreibt ein prüfbares Evidenzpaket.</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a>
</p>

<p align="center">
  <img src="./docs/assets/guard-demo.png" alt="agent-pr-guard Terminal-Ausgabe" width="720">
</p>

## Hauptfunktionen

1. 🧮 **Risikobewertung (0–100) mit Begründung.** Zehn deterministische Regeln decken sensible Pfade, fehlende Tests, große Diffs, Abhängigkeits-/CI-/Migrationsänderungen, Auth-Code, Binärdateien, zu viele Dateien und verdächtige hinzugefügte Zeilen ab.
2. 🗂️ **Empfohlene Review-Reihenfolge mit Erklärung pro Datei.** `--explain` sagt, welche Regel jede Datei dorthin brachte — damit ein Mensch zuerst `src/auth/session.ts` ansieht und nicht die README.
3. 🧾 **Evidenzpaket.** Ein JSON mit Tool-/Regelversion, Entscheidung, Gründen und einem SHA-256-Digest der PR-Form — ohne Dateiinhalte.
4. 🧩 **Fünf Framework-Regelpakete.** `node`, `python`, `go`, `java`, `iac` ergänzen stack-spezifische sensible Pfade und Testmuster.
5. 🤖 **Optionale modellgestützte Prüfung.** Standardmäßig aus; `--llm` fragt einen OpenAI-kompatiblen Endpoint um eine zweite Meinung zu High-Risk-PRs. Das deterministische Ergebnis bleibt bestehen.
6. 🐙 **GitHub App + GitHub Action + CLI.** Überall dieselben Regeln: lokal vor dem Push ausführen, einen PR in der CI prüfen oder die App kommentieren, einen Check Run posten und verdächtige Zeilen inline markieren lassen.

## Quick Start

### CLI (npx)

```bash
# in einem Repo-Checkout, gegen den letzten Commit
npx agent-pr-guard check --range HEAD~1..HEAD

# Erklärung pro Datei
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# Evidenzpaket schreiben; Exit-Code ungleich null (2), wenn ein menschliches Review empfohlen wird
npx agent-pr-guard check --json --evidence guard-report.json

# SARIF 2.1.0 für GitHub Code Scanning schreiben; --fail-on block lässt Review-only-PRs passieren
npx agent-pr-guard check --range HEAD~1..HEAD --sarif agent-pr-guard.sarif --fail-on block

# Startkonfiguration schreiben oder Regeln mit aktuellen Gewichten anzeigen
npx agent-pr-guard init
npx agent-pr-guard rules
```

> [!NOTE]
> Das npm-Paket ist noch nicht veröffentlicht. Bis dahin aus dem Quellcode bauen: `pnpm install && pnpm -r build`, dann `node packages/cli/dist/bin.js check --range HEAD~1..HEAD` ausführen.

Exit-Codes: `0` bestanden, `2` menschliches Review empfohlen, `3` durch eine konfigurierte `blockOn`-Regel blockiert, `1` Nutzungsfehler.

### Aus dem Quellcode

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
  security-events: write   # nur für upload-sarif nötig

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

| Eingabe | Standard | Beschreibung |
|---|---|---|
| `range` | `HEAD~1..HEAD` | Git-Revisionsbereich zur Analyse |
| `config` | — | Pfad zur YAML-Konfigurationsdatei |
| `fail-on` | `review` | Niedrigste Entscheidung, die den Schritt scheitern lässt: `review` oder `block` |
| `evidence` | `agent-pr-guard-evidence.json` | Zielpfad für die Evidenz-JSON |
| `sarif` | `agent-pr-guard.sarif` | Zielpfad für den SARIF-Bericht |

Outputs: `decision`, `score`, `level`. Um SARIF ins Code Scanning hochzuladen, nach diesem Schritt `github/codeql-action/upload-sarif@v3` hinzufügen.

## GitHub App

Füge die App einem Repository hinzu; sie reagiert auf `pull_request`-Events (`opened`, `synchronize`, `reopened`, `ready_for_review`) und:

1. lädt die PR-Dateien,
2. führt dieselben Regeln aus,
3. postet/aktualisiert einen Kommentar mit Zusammenfassung und Evidenz-JSON,
4. erstellt einen abgeschlossenen Check Run (`success` / `neutral` / `failure`),
5. postet einen Inline-Kommentar zu jeder verdächtigen hinzugefügten Zeile (max. 20 pro PR; `AGENT_PR_GUARD_INLINE_COMMENTS=false` deaktiviert das).

Benötigte App-Berechtigungen: **Pull requests: read & write** (Inline-Kommentare), **Contents: read**, **Checks: write**, **Issues: write** (für den Kommentar). Events: **Pull request**.

### Selbst betreiben

```bash
cd apps/github-app
cp .env.example .env   # GITHUB_APP_ID, GITHUB_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET, PORT ausfüllen
pnpm build
node dist/index.js
```

Oder mit Docker: `docker compose -f apps/github-app/docker-compose.yml up -d --build`. Port 3000 per Tunnel oder kleinen Host öffentlich machen und die Webhook-URL der App auf `https://<host>/webhook` setzen. `GET /health` liefert `{"ok":true}`.

## Configuration

Lege `.agent-pr-guard.yml` in die Repo-Wurzel. Alles ist optional; die Standardwerte stehen in `packages/core/rules/default.yaml`.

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
blockOn: []        # z. B. [suspicious-content], um eine Warnung zu einem harten Block zu machen
packs: [node]      # Framework-Pakete: node, python, go, java, iac

# Optionale modellgestützte Prüfung. Nur mit enabled: true oder --llm aktiv.
llm:
  enabled: false
  endpoint: https://api.openai.com/v1   # beliebige OpenAI-kompatible chat-completions-Basis-URL
  model: gpt-4o-mini
  apiKeyEnv: AGENT_PR_GUARD_LLM_API_KEY  # der Schlüssel bleibt in der Umgebungsvariable
  minLevel: high                          # nur ab diesem Risikolevel ausführen
```

## Rules

| Regel-ID | Wird ausgelöst, wenn |
|---|---|
| `suspicious-content` | Hinzugefügte Zeilen Muster wie `curl … \| sh`, `eval(`, `os.system(`, übersprungene Tests, private Schlüssel, token-förmige Strings, Prompt-Injection-Text, `rm -rf /` enthalten |
| `auth-change` | Auth-/Zugriffskontrollcode geändert |
| `migration-change` | Migrations- oder Schema-Dateien geändert |
| `sensitive-path` | Konfigurierte sensible Globs (`.env*`, `.github/workflows/**`, `infra/**`) passen |
| `missing-tests` | Codedateien geändert, aber keine Testdatei hinzugefügt/geändert |
| `ci-change` | CI-Konfiguration geändert |
| `dependency-change` | Abhängigkeitsmanifest oder Lockfile geändert |
| `large-diff` | Mehr geänderte Zeilen als `largeDiffLines` |
| `too-many-files` | Mehr als `maxFiles` Dateien geändert |
| `binary-file` | Binärdatei ohne verwertbaren Diff geändert |

Risiko ist eine Triage-Schätzung, kein Korrektheitsurteil. Standard-`blockOn` ist leer: Ein Mensch bleibt für jede Merge-Entscheidung verantwortlich.

## Unterstützte Regelpakete

| Paket | Ergänzt sensible Pfade wie | Ergänzt Testmuster wie |
|---|---|---|
| `node` | `package.json`, Lockfiles, `tsconfig*.json`, `vite.config.*` | `*.test.ts`, `*.spec.tsx`, `__tests__/**` |
| `python` | `pyproject.toml`, `requirements*.txt`, `alembic/**`, `settings.py`, `.env*` | `test_*.py`, `*_test.py`, `conftest.py` |
| `go` | `go.mod`, `go.sum`, `migrations/**`, `*.sql` | `*_test.go` |
| `java` | `pom.xml`, `build.gradle*`, `application*.yml`, `src/main/resources/**` | `src/test/**`, `*Test.java` |
| `iac` | `*.tf`, `*.tfvars`, `helm/**`, `k8s/**`, `Dockerfile*`, `.github/workflows/**` | `tests/**`, `*.test.ts`, `policy/**` |

Pakete ergänzen nur Pfade und Testmuster; Gewichte und Schwellenwerte bleiben unverändert.

## Repository-Struktur

```text
agent-pr-guard/
├── packages/
│   ├── core/        # Regeln, Risikobewertung, Evidenz, Konfigurationsladen
│   └── cli/         # `agent-pr-guard check` Einstiegspunkt
├── apps/
│   └── github-app/  # Webhook-Server: Kommentar + Check Run
├── .github/workflows/ci.yml
├── vitest.config.ts
└── pnpm-workspace.yaml
```

## ❤️ Mitmachen

Issues und Pull Requests sind immer willkommen! Wenn eine Regel auf einem Diff greift, wo du die Bewertung anders siehst, öffne ein Issue mit dem (anonymisierten) Diff und deiner Erwartung.

- Regel anpassen: `packages/core/src/rules.ts` + ein Test in `packages/core/test/`.
- Framework-Paket hinzufügen: `packages/core/src/packs.ts`.
- Vollständiger Leitfaden in [CONTRIBUTING.md](CONTRIBUTING.md).

### Entwicklungsumgebung

```bash
pnpm install
pnpm -r build       # alle Pakete bauen
pnpm test           # vitest
pnpm -r typecheck
```

## 🌍 Community

- [GitHub Issues](https://github.com/tinyxinxin/agent-pr-guard/issues) — Fehler, Regel-Feedback, Ideen
- [GitHub Discussions](https://github.com/tinyxinxin/agent-pr-guard/discussions) — Nutzungsfragen und Beispiele

## ❤️ Besonderer Dank

Danke an alle, die es in einem echten Repository ausprobieren und mir sagen, wo die Bewertung falsch liegt.

<a href="https://github.com/tinyxinxin/agent-pr-guard/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=tinyxinxin/agent-pr-guard&max=100&columns=10" alt="Mitwirkende" />
</a>

## ⭐ Star History

> [!TIP]
> Wenn dir dieses Projekt geholfen hat oder seine Zukunft dich interessiert, gib ihm bitte einen Star. Das ist die treibende Kraft hinter diesem Open-Source-Projekt.

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=tinyxinxin/agent-pr-guard&type=Date)](https://star-history.com/#tinyxinxin/agent-pr-guard&Date)

</div>

<div align="center">

_KI-Agenten schreiben schneller, als Menschen prüfen können — dieses Tool bremst sie nicht, es sagt nur, wo man zuerst hinsehen sollte._

</div>

## Lizenz

Apache-2.0. Siehe [LICENSE](LICENSE).
