# GitHub App setup

1. GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App**.
2. Fill in:
   - **Homepage URL:** the repository URL.
   - **Webhook URL:** `https://<your-host>/webhook` (use a tunnel such as Cloudflare Tunnel or ngrok while testing locally).
   - **Webhook secret:** generate a random string and put it in `GITHUB_WEBHOOK_SECRET`.
3. Permissions:
   - Repository → **Checks:** Read & write
   - Repository → **Issues:** Read & write (used for the PR summary comment)
   - Repository → **Pull requests:** Read & write (inline review comments on suspicious added lines)
   - Repository → **Contents:** Read-only
4. Subscribe to events: **Pull request**.
5. After creating the App, click **Generate a private key** and download the `.pem`.
6. Fill `apps/github-app/.env`:
   ```
   GITHUB_APP_ID=<the numeric App ID>
   GITHUB_PRIVATE_KEY=<the PEM, newlines escaped as \n, or a file path if you adjust handler.ts>
   GITHUB_WEBHOOK_SECRET=<the webhook secret>
   PORT=3000
   ```
7. Install the App on the target repositories.
8. Run `pnpm --filter @agent-pr-guard/github-app build && node apps/github-app/dist/index.js`.
9. Open a pull request; the App comments once and updates the same comment on later pushes (it looks for the `<!-- agent-pr-guard:<n> -->` marker).

## Notes

- `GET /health` → `{"ok":true,...}` for liveness checks.
- If a PR has more than 30 pages × 100 files, the scan truncates; open an issue if that matters to you.
- The App does not persist any repository data.
- The App reads `.agent-pr-guard.yml` from the repository at the PR head SHA and falls back to defaults when it is missing or invalid.
- Draft PRs are skipped; the check runs when the PR is opened, pushed to, reopened or marked ready for review.
- Model-assisted review is off unless `llm.enabled: true` in the repo config or `AGENT_PR_GUARD_LLM_ENABLED=true` in the App environment. A failed model call is recorded in the evidence and never blocks the deterministic result.
