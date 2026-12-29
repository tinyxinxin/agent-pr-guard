<h1 align="center">agent-pr-guard</h1>

<p align="center">
  <strong>Garde à priorité preuve, à niveau de risque, pour les pull requests générées par IA.</strong><br/>
  Note chaque PR avec des règles explicables, suggère un ordre de revue et produit un paquet de preuves vérifiable — sans appeler de modèle, sans stocker votre code source, sans remplacer votre CI.
</p>

<p align="center">
  <a href="#quick-start"><strong>Démarrage rapide</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-action"><strong>GitHub Action</strong></a>
  &nbsp; · &nbsp;
  <a href="#github-app"><strong>GitHub App</strong></a>
  &nbsp; · &nbsp;
  <a href="#configuration"><strong>Configuration</strong></a>
  &nbsp; · &nbsp;
  <a href="#rules"><strong>Règles</strong></a>
</p>

<p align="center">
  <a href="https://github.com/tinyxinxin/agent-pr-guard/releases/latest"><img src="https://img.shields.io/github/v/release/tinyxinxin/agent-pr-guard?color=2f81f7" alt="Dernière version"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Licence"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard"><img src="https://img.shields.io/badge/Node.js-20%2B-5fa04e.svg" alt="Node.js"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tinyxinxin/agent-pr-guard/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="https://github.com/tinyxinxin/agent-pr-guard/stargazers"><img src="https://img.shields.io/github/stars/tinyxinxin/agent-pr-guard?color=yellow" alt="Stars"></a>
</p>

---

<p align="center">Les agents IA ouvrent désormais une grande part des pull requests, tandis que les files de revue et les incidents augmentent plus vite que la capacité de revue. agent-pr-guard lit un diff, note le risque avec des règles déterministes et reproductibles, indique quoi regarder en premier et écrit un paquet de preuves vérifiable.</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a>
</p>

<p align="center">
  <img src="./docs/assets/guard-demo.png" alt="Sortie terminal de agent-pr-guard" width="720">
</p>

## Fonctionnalités principales

1. 🧮 **Score de risque (0–100) avec justification.** Dix règles déterministes couvrent chemins sensibles, tests manquants, diffs volumineux, changements de dépendances/CI/migrations, code d'authentification, fichiers binaires, trop de fichiers et lignes ajoutées suspectes.
2. 🗂️ **Ordre de revue suggéré, avec explication par fichier.** `--explain` indique quelle règle a placé chaque fichier là — pour qu'un humain regarde `src/auth/session.ts` avant le README.
3. 🧾 **Paquet de preuves.** Un JSON avec la version de l'outil/règles, la décision, les raisons et un digest SHA-256 de la forme de la PR — sans le contenu des fichiers.
4. 🧩 **Cinq packs de règles par framework.** `node`, `python`, `go`, `java`, `iac` ajoutent des chemins sensibles et motifs de tests propres à la stack.
5. 🤖 **Revue assistée par modèle optionnelle.** Désactivée par défaut ; `--llm` demande un second avis à un endpoint compatible OpenAI pour les PR à haut risque. Le résultat déterministe reste la référence.
6. 🐙 **GitHub App + GitHub Action + CLI.** Mêmes règles partout : exécutez localement avant de pousser, vérifiez une PR en CI, ou laissez l'App commenter, poster un check run et signaler les lignes suspectes en ligne.

## Quick Start

### CLI (npx)

```bash
# depuis un checkout du dépôt, sur le dernier commit
npx agent-pr-guard check --range HEAD~1..HEAD

# explication par fichier
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# écrit le paquet de preuves et sort en code non nul (2) si une revue humaine est recommandée
npx agent-pr-guard check --json --evidence guard-report.json

# écrit un rapport SARIF 2.1.0 pour GitHub Code Scanning ; --fail-on block laisse passer les PR à revue seule
npx agent-pr-guard check --range HEAD~1..HEAD --sarif agent-pr-guard.sarif --fail-on block

# génère une configuration de départ, ou liste les règles avec leurs poids actuels
npx agent-pr-guard init
npx agent-pr-guard rules
```

> [!NOTE]
> Le paquet npm n'est pas encore publié. En attendant, compilez depuis les sources : `pnpm install && pnpm -r build`, puis exécutez `node packages/cli/dist/bin.js check --range HEAD~1..HEAD`.

Codes de sortie : `0` réussi, `2` revue humaine recommandée, `3` bloqué par une règle `blockOn` configurée, `1` erreur d'usage.

### Depuis les sources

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
  security-events: write   # nécessaire uniquement pour upload-sarif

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

| Entrée | Défaut | Description |
|---|---|---|
| `range` | `HEAD~1..HEAD` | Plage de révisions Git à analyser |
| `config` | — | Chemin du fichier de configuration YAML |
| `fail-on` | `review` | Décision minimale qui fait échouer l'étape : `review` ou `block` |
| `evidence` | `agent-pr-guard-evidence.json` | Où écrire le JSON de preuves |
| `sarif` | `agent-pr-guard.sarif` | Où écrire le rapport SARIF |

Sorties : `decision`, `score`, `level`. Pour téléverser le SARIF vers Code Scanning, ajoutez `github/codeql-action/upload-sarif@v3` après cette étape.

## GitHub App

Ajoutez l'App à un dépôt ; elle réagit aux événements `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`) et :

1. récupère les fichiers de la PR,
2. exécute les mêmes règles,
3. poste/met à jour un commentaire contenant le résumé et le JSON de preuves,
4. crée un check run terminé (`success` / `neutral` / `failure`),
5. poste un commentaire en ligne sur chaque ligne ajoutée suspecte (max. 20 par PR ; `AGENT_PR_GUARD_INLINE_COMMENTS=false` désactive cela).

Permissions requises pour l'App : **Pull requests: read & write** (commentaires en ligne), **Contents: read**, **Checks: write**, **Issues: write** (pour le commentaire). Événement : **Pull request**.

### L'exécuter vous-même

```bash
cd apps/github-app
cp .env.example .env   # renseignez GITHUB_APP_ID, GITHUB_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET, PORT
pnpm build
node dist/index.js
```

Ou avec Docker : `docker compose -f apps/github-app/docker-compose.yml up -d --build`. Exposez le port 3000 via un tunnel ou un petit hôte, et définissez l'URL de webhook de l'App sur `https://<host>/webhook`. `GET /health` renvoie `{"ok":true}`.

## Configuration

Déposez `.agent-pr-guard.yml` à la racine du dépôt. Tout est optionnel ; les valeurs par défaut sont dans `packages/core/rules/default.yaml`.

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
blockOn: []        # ex. [suspicious-content] pour transformer un avertissement en blocage dur
packs: [node]      # packs de framework : node, python, go, java, iac

# Revue assistée par modèle optionnelle. Désactivée sauf enabled: true ou --llm.
llm:
  enabled: false
  endpoint: https://api.openai.com/v1   # toute URL de base chat completions compatible OpenAI
  model: gpt-4o-mini
  apiKeyEnv: AGENT_PR_GUARD_LLM_API_KEY  # la clé reste dans la variable d'environnement
  minLevel: high                          # n'exécuter qu'à partir de ce niveau de risque
```

## Rules

| ID de règle | Se déclenche quand |
|---|---|
| `suspicious-content` | Les lignes ajoutées correspondent à `curl … \| sh`, `eval(`, `os.system(`, tests ignorés, clés privées, chaînes de type jeton, texte d'injection de prompt, `rm -rf /` |
| `auth-change` | Modifie du code d'authentification/contrôle d'accès |
| `migration-change` | Modifie des fichiers de migration ou de schéma |
| `sensitive-path` | Correspond aux globs sensibles configurés (`.env*`, `.github/workflows/**`, `infra/**`) |
| `missing-tests` | Modifie des fichiers de code sans ajouter/modifier de test |
| `ci-change` | Modifie la configuration CI |
| `dependency-change` | Modifie un manifeste ou un fichier de verrouillage de dépendances |
| `large-diff` | Plus de lignes modifiées que `largeDiffLines` |
| `too-many-files` | Plus de `maxFiles` fichiers modifiés |
| `binary-file` | Modifie un fichier binaire non différentiable |

Le risque est une estimation de triage, pas un verdict de correction. Le `blockOn` par défaut est vide : un humain reste responsable de chaque décision de fusion.

## Packs de règles pris en charge

| Pack | Ajoute des chemins sensibles comme | Ajoute des motifs de tests comme |
|---|---|---|
| `node` | `package.json`, lockfiles, `tsconfig*.json`, `vite.config.*` | `*.test.ts`, `*.spec.tsx`, `__tests__/**` |
| `python` | `pyproject.toml`, `requirements*.txt`, `alembic/**`, `settings.py`, `.env*` | `test_*.py`, `*_test.py`, `conftest.py` |
| `go` | `go.mod`, `go.sum`, `migrations/**`, `*.sql` | `*_test.go` |
| `java` | `pom.xml`, `build.gradle*`, `application*.yml`, `src/main/resources/**` | `src/test/**`, `*Test.java` |
| `iac` | `*.tf`, `*.tfvars`, `helm/**`, `k8s/**`, `Dockerfile*`, `.github/workflows/**` | `tests/**`, `*.test.ts`, `policy/**` |

Les packs n'ajoutent que des chemins et des motifs de tests ; ils ne modifient ni les poids ni les seuils.

## Structure du dépôt

```text
agent-pr-guard/
├── packages/
│   ├── core/        # règles, scoring de risque, preuves, chargement de config
│   └── cli/         # point d'entrée `agent-pr-guard check`
├── apps/
│   └── github-app/  # serveur webhook : commentaire + check run
├── .github/workflows/ci.yml
├── vitest.config.ts
└── pnpm-workspace.yaml
```

## ❤️ Contribution

Les issues et pull requests sont toujours les bienvenues ! Si une règle déclenche sur un diff où vous n'êtes pas d'accord avec le score, ouvrez une issue avec le diff (anonymisé) et ce que vous attendiez.

- Ajuster une règle : `packages/core/src/rules.ts` + un test dans `packages/core/test/`.
- Ajouter un pack de framework : `packages/core/src/packs.ts`.
- Guide complet dans [CONTRIBUTING.md](CONTRIBUTING.md).

### Environnement de développement

```bash
pnpm install
pnpm -r build       # construire tous les paquets
pnpm test           # vitest
pnpm -r typecheck
```

## 🌍 Communauté

- [GitHub Issues](https://github.com/tinyxinxin/agent-pr-guard/issues) — bugs, retours sur les règles, idées
- [GitHub Discussions](https://github.com/tinyxinxin/agent-pr-guard/discussions) — questions d'usage et exemples

## ❤️ Remerciements

Merci à toutes les personnes qui l'essaient sur un vrai dépôt et me disent où le score est faux.

<a href="https://github.com/tinyxinxin/agent-pr-guard/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=tinyxinxin/agent-pr-guard&max=100&columns=10" alt="Contributeurs" />
</a>

## ⭐ Star History

> [!TIP]
> Si ce projet vous a aidé ou si son avenir vous intéresse, donnez-lui une Star. C'est le moteur qui maintient ce projet open source.

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=tinyxinxin/agent-pr-guard&type=Date)](https://star-history.com/#tinyxinxin/agent-pr-guard&Date)

</div>

<div align="center">

_Les agents IA écrivent plus vite que les humains ne peuvent relire — cet outil ne les ralentit pas, il dit simplement où regarder en premier._

</div>

## Licence

Apache-2.0. Voir [LICENSE](LICENSE).
