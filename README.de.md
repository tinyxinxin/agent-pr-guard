# agent-pr-guard

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | **Deutsch** | [Français](README.fr.md)

**Risikobasierte, evidenzorientierte Absicherung für KI-generierte Pull Requests.**

Es liest den Diff eines Pull Requests, bewertet das Risiko mit erklärbaren Regeln, schlägt eine Review-Reihenfolge vor und liefert ein prüfbares Evidenzpaket – ohne ein Modell aufzurufen, ohne Quellcode zu speichern und ohne deine CI zu ersetzen.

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

## Warum

- KI-Agenten eröffnen inzwischen einen großen Anteil der Pull Requests, während Review-Warteschlangen und Vorfälle schneller wachsen als die Review-Kapazität.
- Bestehende KI-Reviewer beantworten „Was sieht falsch aus?“ mit probabilistischem Text. **agent-pr-guard beantwortet „Wie sorgfältig sollte das geprüft werden und welche Belege gibt es?“** – mit deterministischen, reproduzierbaren Regeln.
- Standardmäßig wird nichts blockiert. Du aktivierst `blockOn`-Regeln selbst; alles andere ist eine Empfehlung plus ein Artefakt.

## Was es tut

- **Risikobewertung (0–100) mit Begründung.** Sensible Pfade, fehlende Tests, große Diffs, Abhängigkeits-/CI-/Migrationsänderungen, Auth-Code, Binärdateien, zu viele Dateien, verdächtige hinzugefügte Zeilen.
- **Empfohlene Review-Reihenfolge mit Erklärung pro Datei.** Ordnet Dateien nach Risiko, und `--explain` sagt, welche Regel jede Datei dorthin brachte.
- **Evidenzpaket.** Ein JSON mit Tool-/Regelversion, Entscheidung, Gründen und einem SHA-256-Digest der PR-Form (ohne Dateiinhalte), teilbar und reproduzierbar.
- **Fünf Framework-Regelpakete.** `node`, `python`, `go`, `java`, `iac` ergänzen stack-spezifische sensible Pfade und Testmuster; aktiv mit `packs: [node, python]`.
- **Optionale modellgestützte Prüfung (standardmäßig aus).** `--llm` fragt einen OpenAI-kompatiblen Endpoint um eine zweite Meinung zu High-Risk-PRs; das deterministische Ergebnis bleibt bestehen, Fehler werden in der Evidenz festgehalten.
- **GitHub App + CLI.** Dieselben Regeln in beiden: lokal vor dem Push ausführen oder die App den PR kommentieren und einen Check Run posten lassen. Die App liest `.agent-pr-guard.yml` aus dem Repo und überspringt Draft-PRs.

## Schnellstart (CLI)

```bash
# in einem Repo-Checkout, gegen den letzten Commit
npx agent-pr-guard check --range HEAD~1..HEAD

# Erklärung pro Datei
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# Evidenzpaket schreiben; Exit-Code ungleich null (2), wenn ein menschliches Review empfohlen wird
npx agent-pr-guard check --json --evidence guard-report.json

# optional: OpenAI-kompatibles Modell um eine zweite Meinung zu High-Risk-PRs bitten
npx agent-pr-guard check --range HEAD~1..HEAD --llm
```

Exit-Codes: `0` bestanden, `2` menschliches Review empfohlen, `3` durch eine konfigurierte `blockOn`-Regel blockiert, `1` Nutzungsfehler.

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

Port 3000 per Tunnel oder kleinen Host öffentlich machen und die Webhook-URL der App auf `https://<host>/webhook` setzen. `GET /health` liefert `{"ok":true}`.

## Konfiguration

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

## Regeln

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

### Regelpakete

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

## Entwicklung

```bash
pnpm install
pnpm -r build       # alle Pakete bauen
pnpm test           # vitest
pnpm -r typecheck
```

## Lizenz

Apache-2.0. Siehe [LICENSE](LICENSE).
