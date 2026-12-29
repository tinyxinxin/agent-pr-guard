# agent-pr-guard

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [Deutsch](README.de.md) | **Français**

**Garde à priorité preuve, à niveau de risque, pour les pull requests générées par IA.**

Il lit le diff d'une pull request, note le risque avec des règles explicables, suggère un ordre de revue et produit un paquet de preuves vérifiable — sans appeler de modèle, sans stocker votre code source, sans remplacer votre CI.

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

## Pourquoi

- Les agents IA ouvrent désormais une grande part des pull requests, tandis que les files de revue et les incidents augmentent plus vite que la capacité de revue.
- Les relecteurs IA existants répondent « qu'est-ce qui semble incorrect ? » par du texte probabiliste. **agent-pr-guard répond « à quel point cette PR doit-elle être vérifiée, et quelles sont les preuves ? »** avec des règles déterministes et reproductibles.
- Il ne bloque rien par défaut. Vous activez vous-même les règles `blockOn` ; le reste n'est qu'une recommandation accompagnée d'un artefact.

## Ce qu'il fait

- **Score de risque (0–100) avec justification.** Chemins sensibles, tests manquants, diffs volumineux, changements de dépendances/CI/migrations, code d'authentification, fichiers binaires, trop de fichiers, lignes ajoutées suspectes.
- **Ordre de revue suggéré, avec explication par fichier.** Classe les fichiers par risque, et `--explain` indique quelle règle a placé chaque fichier là.
- **Paquet de preuves.** Un JSON avec la version de l'outil/règles, la décision, les raisons et un digest SHA-256 de la forme de la PR (sans le contenu des fichiers), partageable et reproductible.
- **Cinq packs de règles par framework.** `node`, `python`, `go`, `java`, `iac` ajoutent des chemins sensibles et motifs de tests propres à la stack ; activer avec `packs: [node, python]`.
- **Revue assistée par modèle optionnelle (désactivée par défaut).** `--llm` demande un second avis à un endpoint compatible OpenAI pour les PR à haut risque ; le résultat déterministe reste la référence, et un échec est consigné dans les preuves.
- **GitHub App + CLI.** Mêmes règles dans les deux : exécutez localement avant de pousser, ou laissez l'App commenter la PR et poster un check run. L'App lit `.agent-pr-guard.yml` du dépôt et ignore les PR en brouillon.

## Démarrage rapide (CLI)

```bash
# depuis un checkout du dépôt, sur le dernier commit
npx agent-pr-guard check --range HEAD~1..HEAD

# explication par fichier
npx agent-pr-guard check --range HEAD~1..HEAD --explain

# écrit le paquet de preuves et sort en code non nul (2) si une revue humaine est recommandée
npx agent-pr-guard check --json --evidence guard-report.json

# optionnel : demander un second avis à un modèle compatible OpenAI pour les PR à haut risque
npx agent-pr-guard check --range HEAD~1..HEAD --llm
```

Codes de sortie : `0` réussi, `2` revue humaine recommandée, `3` bloqué par une règle `blockOn` configurée, `1` erreur d'usage.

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

Exposez le port 3000 via un tunnel ou un petit hôte, et définissez l'URL de webhook de l'App sur `https://<host>/webhook`. `GET /health` renvoie `{"ok":true}`.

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

## Règles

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

### Packs de règles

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

## Développement

```bash
pnpm install
pnpm -r build       # construire tous les paquets
pnpm test           # vitest
pnpm -r typecheck
```

## Licence

Apache-2.0. Voir [LICENSE](LICENSE).
